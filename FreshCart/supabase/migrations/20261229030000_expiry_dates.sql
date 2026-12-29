-- Expiry dates. Every lot of an item keeps its date and how many of it are left; the shop is
-- told before it expires, and what has expired is not sold online. Needs 20261229020000 first.
-- Safe to run twice.
begin;

-- A lot bought in may have no packing date. Lots saved only for a printed label count nothing.
alter table public.stock_batches alter column packed_on drop not null;
alter table public.stock_batches add column if not exists quantity numeric(12, 3);
alter table public.stock_batches drop constraint if exists stock_batches_quantity_check;
alter table public.stock_batches add constraint stock_batches_quantity_check check (quantity >= 0);

create index if not exists stock_batches_variant_expiry_idx
  on public.stock_batches (variant_id, expires_on) where quantity > 0;

-- The name of a lot that is known only by its date.
create or replace function public.expiry_batch(p_expires_on date)
returns text
language sql
immutable
set search_path = ''
as $$
  select 'EXP-' || to_char(p_expires_on, 'YYYYMMDD');
$$;

-- How many of an item are past their date. An item may still be sold on the date itself.
create or replace function public.expired_units(p_variant_id uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(stock_batches.quantity), 0)
  from public.stock_batches
  where stock_batches.variant_id = p_variant_id
    and stock_batches.quantity > 0
    and stock_batches.expires_on < (now() at time zone 'Asia/Kolkata')::date;
$$;

-- Adds to the lot of a date. Without a date there is nothing to keep.
create or replace function public.put_expiry_lot(
  p_variant_id uuid, p_expires_on date, p_quantity numeric
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.stock_batches (business_id, variant_id, batch_number, expires_on, quantity)
  select product_variants.business_id, product_variants.id, public.expiry_batch(p_expires_on),
    p_expires_on, p_quantity
  from public.product_variants
  where product_variants.id = p_variant_id and p_expires_on is not null
  on conflict (variant_id, batch_number) do update
  set quantity = coalesce(stock_batches.quantity, 0) + excluded.quantity;
$$;

-- When stock goes out, what expires first goes first; what has already expired is not sold, so it
-- stays until the shop takes it off. The lots never hold more than the stock.
create or replace function public.settle_expiry_lots()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.stock_batches
  set quantity = lots.left_over
  from (
    select stock_batches.id, least(
      stock_batches.quantity,
      greatest(new.stock_quantity - coalesce(sum(stock_batches.quantity) over (
        order by
          stock_batches.expires_on < (now() at time zone 'Asia/Kolkata')::date desc,
          stock_batches.expires_on desc, stock_batches.id
        rows between unbounded preceding and 1 preceding
      ), 0), 0)
    ) as left_over
    from public.stock_batches
    where stock_batches.variant_id = new.id
      and stock_batches.quantity > 0
      and stock_batches.expires_on is not null
  ) as lots
  where stock_batches.id = lots.id and stock_batches.quantity <> lots.left_over;
  return null;
end;
$$;
drop trigger if exists settle_expiry_lots on public.product_variants;
create trigger settle_expiry_lots
  after update of stock_quantity on public.product_variants
  for each row when (new.stock_quantity < old.stock_quantity)
  execute function public.settle_expiry_lots();

-- Packs that were repacked before this update.
update public.stock_batches
set quantity = least((item ->> 'quantity')::numeric, greatest(product_variants.stock_quantity, 0))
from public.repacks
cross join lateral jsonb_array_elements(repacks.items) as item
join public.product_variants on product_variants.id = (item ->> 'variant_id')::uuid
where stock_batches.repack_id = repacks.id
  and stock_batches.variant_id = product_variants.id
  and stock_batches.expires_on is not null
  and stock_batches.quantity is null;

-- For stock that is already on the shelf. Resolves to nothing; the page loads the lots again.
create or replace function public.add_expiry_lot(
  p_variant_id uuid, p_expires_on date, p_quantity numeric
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.lock_own_purchases();
  v_variant public.product_variants;
  v_free numeric;
begin
  select * into v_variant from public.product_variants
  where product_variants.id = p_variant_id and product_variants.business_id = v_business_id
  for update;
  if not found then
    raise exception 'This item was not found in your shop' using detail = 'NOT_FOUND';
  end if;
  if p_expires_on is null or p_expires_on not between '2000-01-01' and '2100-01-01' then
    raise exception 'Choose the expiry date' using detail = 'INVALID_DATE';
  end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity <> round(p_quantity, 3)
    or (p_quantity % 1 <> 0 and not v_variant.is_loose) then
    raise exception 'Enter how many have this date' using detail = 'INVALID_QUANTITY';
  end if;
  select v_variant.stock_quantity - coalesce(sum(stock_batches.quantity), 0) into v_free
  from public.stock_batches
  where stock_batches.variant_id = p_variant_id and stock_batches.expires_on is not null;
  if p_quantity > v_free then
    raise exception 'Only % in stock have no expiry date yet', trim_scale(greatest(v_free, 0))
      using detail = 'INSUFFICIENT_STOCK';
  end if;
  perform public.put_expiry_lot(p_variant_id, p_expires_on, p_quantity);
end;
$$;

-- Corrects how many of a lot are left. Thrown away, they also go out of the stock.
create or replace function public.set_expiry_lot(
  p_lot_id uuid, p_quantity numeric, p_thrown_away boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.lock_own_purchases();
  v_variant_id uuid;
  v_lot public.stock_batches;
begin
  select stock_batches.variant_id into v_variant_id from public.stock_batches
  where stock_batches.id = p_lot_id and stock_batches.business_id = v_business_id;
  -- The item is locked first, as in a sale.
  perform 1 from public.product_variants where product_variants.id = v_variant_id for update;
  select * into v_lot from public.stock_batches where stock_batches.id = p_lot_id for update;
  if v_variant_id is null or not found or v_lot.quantity is null then
    raise exception 'These items were not found. Refresh the page.' using detail = 'NOT_FOUND';
  end if;
  if p_quantity is null or p_quantity < 0 or p_quantity > v_lot.quantity
    or p_quantity <> round(p_quantity, 3) then
    raise exception 'Enter a number from 0 to %', trim_scale(v_lot.quantity)
      using detail = 'INVALID_QUANTITY';
  end if;
  update public.stock_batches set quantity = p_quantity where stock_batches.id = p_lot_id;
  if not p_thrown_away or p_quantity = v_lot.quantity then
    return null;
  end if;
  return public.adjust_variant_stock(v_variant_id, p_quantity - v_lot.quantity, 'DAMAGE');
end;
$$;

create or replace function public.save_purchase(
  p_request_id uuid,
  p_supplier_name text,
  p_supplier_phone text,
  p_supplier_gstin text,
  p_bill_number text,
  p_bill_date date,
  p_prices_with_gst boolean,
  p_items jsonb,
  p_is_paid boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.lock_own_purchases();
  v_name text := btrim(regexp_replace(coalesce(p_supplier_name, ''), '\s+', ' ', 'g'));
  v_phone text := nullif(btrim(p_supplier_phone), '');
  v_gstin text := nullif(upper(btrim(p_supplier_gstin)), '');
  v_bill_number text := nullif(btrim(p_bill_number), '');
  v_purchase public.purchases;
  v_supplier public.suppliers;
  v_items jsonb;
  v_line record;
  v_changes jsonb := '[]'::jsonb;
begin
  select * into v_purchase from public.purchases
  where purchases.business_id = v_business_id and purchases.request_id = p_request_id;
  if found then
    return jsonb_build_object('purchase', to_jsonb(v_purchase) - 'business_id', 'changes', v_changes);
  end if;

  if length(v_name) not between 2 and 100 then
    raise exception 'Enter the supplier''s name' using detail = 'INVALID_NAME';
  end if;
  if v_phone !~ '^[0-9]{10}$' then
    raise exception 'Enter a 10-digit phone number' using detail = 'INVALID_PHONE';
  end if;
  if v_gstin !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]{3}$' then
    raise exception 'This GST number is not right. It has 15 letters and numbers.'
      using detail = 'INVALID_GSTIN';
  end if;
  if length(v_bill_number) > 50 then
    raise exception 'The bill number is too long' using detail = 'INVALID_BILL_NUMBER';
  end if;
  if p_bill_date is null or p_bill_date < '2000-01-01'
    or p_bill_date > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'The bill date cannot be after today' using detail = 'INVALID_DATE';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add an item first' using detail = 'EMPTY_BILL';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) as item
    where coalesce((item ->> 'quantity')::numeric, 0) not between 0.001 and 99999
      or (item ->> 'quantity')::numeric <> round((item ->> 'quantity')::numeric, 3)
      or (
        (item ->> 'quantity')::numeric % 1 <> 0
        and not exists (
          select 1 from public.product_variants
          where product_variants.id = (item ->> 'variant_id')::uuid and product_variants.is_loose
        )
      )
      or coalesce((item ->> 'price')::numeric, 0) not between 0.01 and 999999
      or (item ->> 'price_for')::numeric not between 2 and 10000
      or (item ->> 'quantity')::numeric % nullif((item ->> 'price_for')::integer, 0) <> 0
  ) or (
    select count(distinct item ->> 'variant_id') from jsonb_array_elements(p_items) as item
  ) <> jsonb_array_length(p_items) then
    raise exception 'Every item needs a quantity and a price' using detail = 'INVALID_QUANTITY';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_items) as item
    where nullif(item ->> 'expires_on', '')::date
      not between p_bill_date and p_bill_date + 7300
  ) then
    raise exception 'An expiry date must be after the bill date' using detail = 'INVALID_DATE';
  end if;

  insert into public.suppliers as existing (business_id, name, phone, gstin)
  values (v_business_id, v_name, v_phone, v_gstin)
  on conflict (business_id, lower(name)) do update
  set phone = coalesce(excluded.phone, existing.phone),
      gstin = coalesce(excluded.gstin, existing.gstin)
  returning * into v_supplier;

  if exists (
    select 1 from public.purchases
    where purchases.supplier_id = v_supplier.id
      and upper(purchases.bill_number) = upper(v_bill_number)
      and purchases.cancelled_at is null
  ) then
    raise exception 'Bill % from % is already saved', v_bill_number, v_supplier.name
      using detail = 'DUPLICATE_BILL';
  end if;

  -- The page works the amounts out the same way.
  select jsonb_agg(
    jsonb_build_object(
      'variant_id', line.variant_id,
      'name', line.name,
      'label', line.label,
      'quantity', line.quantity,
      'gst_rate', line.gst_rate,
      'hsn_code', line.hsn_code,
      'cost', greatest(round(line.total / line.quantity, 2), 0.01),
      'previous_cost', line.cost_rupees,
      'gst', case
        when p_prices_with_gst then round(line.total * line.rate / (100 + line.rate), 2)
        else line.total - line.amount
      end,
      'total', line.total
    ) || case
      -- Bought in cartons, or sacks, of this many.
      when line.price_for > 1 then jsonb_build_object(
        'price_for', line.price_for, 'is_loose', line.is_loose
      )
      else '{}'::jsonb
    end || case
      when line.expires_on is not null then jsonb_build_object('expires_on', line.expires_on)
      else '{}'::jsonb
    end
    order by line.position
  )
  into v_items
  from (
    select
      product_variants.id as variant_id,
      products.name,
      product_variants.label,
      product_variants.cost_rupees,
      hsn_master.gst_rate,
      products.hsn_code,
      entry.position,
      nullif(entry.item ->> 'expires_on', '')::date as expires_on,
      amounts.quantity,
      product_variants.is_loose,
      amounts.amount,
      amounts.price_for,
      amounts.rate,
      case
        when p_prices_with_gst then amounts.amount
        else round(amounts.amount * (100 + amounts.rate) / 100, 2)
      end as total
    from jsonb_array_elements(p_items) with ordinality as entry (item, position)
    join public.product_variants on product_variants.id = (entry.item ->> 'variant_id')::uuid
    join public.products on products.id = product_variants.product_id
    left join public.hsn_master on hsn_master.hsn_code = products.hsn_code
    cross join lateral (
      select
        trim_scale((entry.item ->> 'quantity')::numeric) as quantity,
        coalesce((entry.item ->> 'price_for')::integer, 1) as price_for,
        round(
          round((entry.item ->> 'price')::numeric, 2) * case
            when (entry.item ->> 'is_total')::boolean then 1
            else (entry.item ->> 'quantity')::numeric
              / coalesce((entry.item ->> 'price_for')::integer, 1)
          end,
          2
        ) as amount,
        coalesce(hsn_master.gst_rate, 0) as rate
    ) as amounts
    where product_variants.business_id = v_business_id and product_variants.is_active
  ) as line;
  if coalesce(jsonb_array_length(v_items), 0) <> jsonb_array_length(p_items) then
    raise exception 'An item is no longer in your shop' using detail = 'NOT_FOUND';
  end if;

  insert into public.purchases (
    business_id, request_id, supplier_id, supplier_name, bill_number, bill_date, items,
    unit_count, gst_rupees, total_rupees, is_paid
  )
  select v_business_id, p_request_id, v_supplier.id, v_supplier.name, v_bill_number, p_bill_date,
    v_items, sum((item ->> 'quantity')::numeric), sum((item ->> 'gst')::numeric),
    sum((item ->> 'total')::numeric), coalesce(p_is_paid, false)
  from jsonb_array_elements(v_items) as item
  returning * into v_purchase;

  -- Always the same order as a sale, so the two cannot block each other.
  for v_line in
    select (item ->> 'variant_id')::uuid as variant_id, (item ->> 'quantity')::numeric as quantity,
      (item ->> 'cost')::numeric as cost, (item ->> 'expires_on')::date as expires_on
    from jsonb_array_elements(v_items) as item
    order by 1
  loop
    update public.product_variants set cost_rupees = v_line.cost
    where product_variants.id = v_line.variant_id;
    v_changes := v_changes || jsonb_build_array(
      public.adjust_variant_stock(v_line.variant_id, v_line.quantity, 'RESTOCK')
    );
    perform public.put_expiry_lot(v_line.variant_id, v_line.expires_on, v_line.quantity);
  end loop;

  return jsonb_build_object('purchase', to_jsonb(v_purchase) - 'business_id', 'changes', v_changes);
end;
$$;


create or replace function public.cancel_purchase(p_purchase_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.lock_own_purchases();
  v_purchase public.purchases;
  v_line record;
  v_variant public.product_variants;
  v_changes jsonb := '[]'::jsonb;
begin
  select * into v_purchase from public.purchases
  where purchases.id = p_purchase_id and purchases.business_id = v_business_id;
  if not found then
    raise exception 'This purchase was not found' using detail = 'NOT_FOUND';
  end if;
  if v_purchase.cancelled_at is not null then
    raise exception 'This purchase is already cancelled' using detail = 'ALREADY_CANCELLED';
  end if;

  for v_line in
    select (item ->> 'variant_id')::uuid as variant_id, (item ->> 'quantity')::numeric as quantity,
      (item ->> 'cost')::numeric as cost, (item ->> 'previous_cost')::numeric as previous_cost,
      item ->> 'name' as name, item ->> 'label' as label,
      (item ->> 'expires_on')::date as expires_on
    from jsonb_array_elements(v_purchase.items) as item
    order by 1
  loop
    select * into v_variant from public.product_variants
    where product_variants.id = v_line.variant_id for update;
    -- Deleted from the shop since then.
    continue when not found;
    if v_variant.stock_quantity < v_line.quantity then
      raise exception 'Some of % (%) are already sold: % left, but % came with this purchase',
        v_line.name, v_line.label, trim_scale(v_variant.stock_quantity), v_line.quantity
        using detail = 'INSUFFICIENT_STOCK';
    end if;
    update public.product_variants set cost_rupees = v_line.previous_cost
    where product_variants.id = v_line.variant_id
      and product_variants.cost_rupees = v_line.cost
      and not exists (
        select 1 from public.purchases as later
        where later.business_id = v_business_id
          and later.cancelled_at is null
          and later.created_at > v_purchase.created_at
          and later.items @> jsonb_build_array(jsonb_build_object('variant_id', v_line.variant_id))
      );
    -- These leave first, not the ones that expire sooner.
    update public.stock_batches
    set quantity = greatest(stock_batches.quantity - v_line.quantity, 0)
    where stock_batches.variant_id = v_line.variant_id
      and stock_batches.batch_number = public.expiry_batch(v_line.expires_on);
    v_changes := v_changes || jsonb_build_array(
      public.adjust_variant_stock(v_line.variant_id, -v_line.quantity, 'ADJUSTMENT')
    );
  end loop;

  update public.purchases set cancelled_at = now() where purchases.id = v_purchase.id;
  return v_changes;
end;
$$;


create or replace function public.repack_bulk_stock(
  p_request_id uuid,
  p_loose_id uuid,
  p_items jsonb,
  p_batch_number text,
  p_packed_on date,
  p_expires_on date
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Also keeps a purchase from changing the buying price at the same time.
  v_business_id uuid := public.lock_own_purchases();
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_batch text := nullif(btrim(p_batch_number), '');
  v_loose public.product_variants;
  v_loose_name text;
  v_repack public.repacks;
  v_items jsonb;
  v_used numeric;
  v_line record;
  v_changes jsonb := '[]'::jsonb;
begin
  select * into v_repack from public.repacks
  where repacks.business_id = v_business_id and repacks.request_id = p_request_id;
  if found then
    return jsonb_build_object('repack', to_jsonb(v_repack) - 'business_id', 'changes', v_changes);
  end if;

  if p_packed_on is null or p_packed_on not between '2000-01-01' and v_today then
    raise exception 'The packing date cannot be after today' using detail = 'INVALID_DATE';
  end if;
  if p_expires_on <= p_packed_on then
    raise exception 'The best-before date must be after the packing date'
      using detail = 'INVALID_DATE';
  end if;
  if length(v_batch) > 30 then
    raise exception 'The batch number is too long' using detail = 'INVALID_BATCH';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Enter how many packs you made' using detail = 'EMPTY_BILL';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) as item
    where coalesce((item ->> 'quantity')::numeric, 0) not between 1 and 99999
      or (item ->> 'quantity')::numeric % 1 <> 0
  ) or (
    select count(distinct item ->> 'variant_id') from jsonb_array_elements(p_items) as item
  ) <> jsonb_array_length(p_items) then
    raise exception 'Every pack needs a whole number' using detail = 'INVALID_QUANTITY';
  end if;

  -- Always the same order as a sale, so the two cannot block each other.
  perform 1 from public.product_variants
  where product_variants.business_id = v_business_id
    and (product_variants.id = p_loose_id or product_variants.id in (
      select (item ->> 'variant_id')::uuid from jsonb_array_elements(p_items) as item
    ))
  order by product_variants.id
  for update;

  select * into v_loose from public.product_variants
  where product_variants.id = p_loose_id and product_variants.business_id = v_business_id
    and product_variants.is_loose and product_variants.is_active;
  if not found then
    raise exception 'This loose item was not found in your shop' using detail = 'NOT_FOUND';
  end if;
  select products.name into v_loose_name from public.products
  where products.id = v_loose.product_id;

  select
    jsonb_agg(
      jsonb_build_object(
        'variant_id', line.id, 'name', line.name, 'label', line.label,
        'quantity', line.quantity, 'kg', trim_scale(line.quantity * line.one_kg)
      )
      order by line.position
    ),
    round(sum(line.quantity * line.one_kg), 3)
  into v_items, v_used
  from (
    select product_variants.id, products.name, product_variants.label, entry.position,
      (entry.item ->> 'quantity')::integer as quantity,
      public.weight_in_kg(product_variants.weight_value, product_variants.weight_unit)
        * product_variants.pack_quantity as one_kg
    from jsonb_array_elements(p_items) with ordinality as entry (item, position)
    join public.product_variants on product_variants.id = (entry.item ->> 'variant_id')::uuid
    join public.products on products.id = product_variants.product_id
    where product_variants.business_id = v_business_id
      and product_variants.is_active
      and product_variants.bulk_variant_id = p_loose_id
      and public.weight_in_kg(product_variants.weight_value, product_variants.weight_unit)
        is not null
  ) as line;
  if coalesce(jsonb_array_length(v_items), 0) <> jsonb_array_length(p_items) then
    raise exception 'A pack is no longer packed from %', v_loose_name using detail = 'NOT_FOUND';
  end if;
  if v_used > v_loose.stock_quantity then
    raise exception 'These packs need % kg, but only % kg of % is left',
      trim_scale(v_used), trim_scale(v_loose.stock_quantity), v_loose_name
      using detail = 'INSUFFICIENT_STOCK';
  end if;

  insert into public.repacks (
    business_id, request_id, loose_variant_id, loose_name, used_kg, items, batch_number,
    packed_on, expires_on
  )
  values (
    v_business_id, p_request_id, p_loose_id, v_loose_name, v_used, v_items,
    -- The next free one of the day.
    coalesce(v_batch, 'P' || to_char(p_packed_on, 'YYMMDD') || '-' || (
      select count(*) + 1 from public.repacks
      where repacks.business_id = v_business_id and repacks.packed_on = p_packed_on
    )),
    p_packed_on, p_expires_on
  )
  returning * into v_repack;

  v_changes := jsonb_build_array(
    public.adjust_variant_stock(p_loose_id, -v_used, 'ADJUSTMENT')
  );
  for v_line in
    select (item ->> 'variant_id')::uuid as variant_id, (item ->> 'quantity')::integer as quantity,
      (item ->> 'kg')::numeric as kg
    from jsonb_array_elements(v_items) as item
    order by 1
  loop
    update public.product_variants
    set
      -- What the loose goods in it cost. Stays as it was when that is not known.
      cost_rupees = case
        when v_loose.cost_rupees is null then product_variants.cost_rupees
        else greatest(round(v_loose.cost_rupees * v_line.kg / v_line.quantity, 2), 0.01)
      end,
      shelf_life_days = case
        when p_expires_on - p_packed_on between 1 and 3650 then p_expires_on - p_packed_on
        else product_variants.shelf_life_days
      end
    where product_variants.id = v_line.variant_id;
    insert into public.stock_batches (
      business_id, variant_id, batch_number, packed_on, expires_on, repack_id, quantity
    )
    values (
      v_business_id, v_line.variant_id, v_repack.batch_number, p_packed_on, p_expires_on,
      v_repack.id, v_line.quantity
    )
    on conflict (variant_id, batch_number) do update
    set packed_on = excluded.packed_on, expires_on = excluded.expires_on,
      repack_id = excluded.repack_id,
      quantity = coalesce(stock_batches.quantity, 0) + excluded.quantity;
    v_changes := v_changes || jsonb_build_array(
      public.adjust_variant_stock(v_line.variant_id, v_line.quantity, 'ADJUSTMENT')
    );
  end loop;
  return jsonb_build_object('repack', to_jsonb(v_repack) - 'business_id', 'changes', v_changes);
end;
$$;


create or replace function public.open_carton(p_carton_id uuid, p_unit_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pack_quantity integer;
  v_lot public.stock_batches;
begin
  -- Always the same order, so two devices cannot block each other.
  perform 1
  from public.product_variants
  where product_variants.id in (p_carton_id, p_unit_id)
    and product_variants.business_id = public.inventory_business_id()
  order by product_variants.id
  for update;

  select carton.pack_quantity into v_pack_quantity
  from public.product_variants as carton
  join public.product_variants as unit on unit.product_id = carton.product_id
  where carton.id = p_carton_id
    and unit.id = p_unit_id
    and carton.business_id = public.inventory_business_id()
    and carton.is_active
    and unit.is_active
    and carton.pack_quantity > 1
    and unit.pack_quantity = 1;
  if not found then
    raise exception 'This box cannot be opened into that item' using detail = 'NOT_FOUND';
  end if;

  -- The packs inside expire with their box. The box that expires first is opened first.
  select * into v_lot from public.stock_batches
  where stock_batches.variant_id = p_carton_id and stock_batches.quantity >= 1
    and stock_batches.expires_on is not null
  order by stock_batches.expires_on
  limit 1;
  if found then
    update public.stock_batches set quantity = stock_batches.quantity - 1
    where stock_batches.id = v_lot.id;
    perform public.put_expiry_lot(p_unit_id, v_lot.expires_on, v_pack_quantity);
  end if;

  return jsonb_build_array(
    public.adjust_variant_stock(p_carton_id, -1, 'ADJUSTMENT'),
    public.adjust_variant_stock(p_unit_id, v_pack_quantity, 'ADJUSTMENT')
  );
end;
$$;


create or replace function public.get_storefront_products()
returns table (
  id uuid,
  name text,
  description text,
  category text,
  image_path text,
  shop_id uuid,
  shop_name text,
  shop_district text,
  created_at timestamptz,
  variants jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  with shops as materialized (
    select business_profiles.*, public.sells_in_bulk(business_profiles.business_type) as is_bulk
    from public.business_profiles
    where business_profiles.approval_status = 'approved'
      and public.can_buy_from(business_profiles.id)
  )
  select
    products.id,
    products.name,
    products.description,
    categories.name,
    products.image_path,
    shops.id,
    shops.business_name,
    shops.district,
    products.created_at,
    packs.variants
  from public.products
  join shops on shops.id = products.business_id
  left join public.categories on categories.id = products.category_id
  join lateral (
    select jsonb_agg(
      jsonb_build_object(
        'id', product_variants.id,
        'label', product_variants.label,
        'weight_value', product_variants.weight_value,
        'weight_unit', product_variants.weight_unit,
        'price', product_variants.price_rupees,
        -- What has expired is not sold online.
        'stock', greatest(
          product_variants.stock_quantity - public.expired_units(product_variants.id), 0
        ),
        'units', product_variants.pack_quantity,
        'is_loose', product_variants.is_loose,
        -- The price and stock are of one, but it is sold only in lots of this many.
        'step', case when shops.is_bulk then public.bulk_step(
          product_variants.carton_quantity, product_variants.pack_quantity,
          product_variants.weight_value, product_variants.weight_unit, product_variants.is_loose
        ) else 1 end
      )
      order by product_variants.price_rupees, product_variants.id
    ) as variants
    from public.product_variants
    where product_variants.product_id = products.id
      and product_variants.is_active
      and (not shops.is_bulk or public.bulk_step(
        product_variants.carton_quantity, product_variants.pack_quantity,
        product_variants.weight_value, product_variants.weight_unit, product_variants.is_loose
      ) is not null)
  ) as packs on packs.variants is not null
  where products.is_active
  order by products.created_at desc, products.id;
$$;


create or replace function public.place_order(
  p_items jsonb,
  p_fulfillment text,
  p_name text,
  p_phone text,
  p_address text,
  p_notes text,
  p_expected_total numeric,
  p_request_id uuid,
  p_slot text default null,
  p_tip numeric default 0,
  p_coupon text default null
)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_customer_id uuid;
  v_name text := nullif(btrim(p_name), '');
  v_address text := nullif(btrim(p_address), '');
  v_notes text := nullif(btrim(p_notes), '');
  v_wanted integer;
  v_found integer := 0;
  v_line record;
  v_shop record;
  v_order_id uuid;
  v_order_ids uuid[];
  v_total numeric := 0;
  v_order_total numeric;
  v_coupon public.coupons;
  v_coupon_used boolean := false;
  v_coupon_here boolean;
  v_delivery numeric;
  v_discount numeric;
  v_tip numeric := coalesce(p_tip, 0);
begin
  select profiles.id into v_customer_id
  from public.profiles
  where profiles.auth_user_id = v_user_id;
  if v_customer_id is null then
    raise exception 'Sign in to place an order' using errcode = '42501', detail = 'NOT_SIGNED_IN';
  end if;

  -- One order at a time per customer, so a double click cannot order twice.
  perform pg_advisory_xact_lock(hashtextextended('order:' || v_customer_id::text, 0));
  select array_agg(orders.id) into v_order_ids
  from public.orders
  where orders.customer_id = v_customer_id
    and orders.idempotency_key like p_request_id::text || ':%';
  if v_order_ids is not null then
    return v_order_ids;
  end if;

  if p_request_id is null then
    raise exception 'The order could not be read' using detail = 'INVALID_ORDER';
  end if;
  if p_fulfillment is null or p_fulfillment not in ('delivery', 'pickup') then
    raise exception 'Choose delivery or pickup' using detail = 'INVALID_ORDER';
  end if;
  if v_name is null or length(v_name) > 100 then
    raise exception 'Enter your name' using detail = 'INVALID_NAME';
  end if;
  if p_phone is null or p_phone !~ '^[0-9]{10}$' then
    raise exception 'Enter a 10-digit phone number' using detail = 'INVALID_PHONE';
  end if;
  if p_fulfillment = 'delivery' and (v_address is null or length(v_address) not between 10 and 500) then
    raise exception 'Enter your full delivery address' using detail = 'INVALID_ADDRESS';
  end if;
  if p_slot is not null and p_slot not in ('express', 'standard', 'morning') then
    raise exception 'Choose a delivery slot' using detail = 'INVALID_ORDER';
  end if;
  if v_tip not between 0 and 500 or (v_tip > 0 and p_fulfillment <> 'delivery') then
    raise exception 'That tip cannot be added' using detail = 'INVALID_ORDER';
  end if;
  if nullif(btrim(p_coupon), '') is not null then
    select * into v_coupon
    from public.coupons
    where coupons.code = upper(btrim(p_coupon)) and coupons.is_active;
    if not found then
      raise exception 'This coupon is not valid' using detail = 'COUPON_INVALID';
    end if;
    if exists (
      select 1 from public.orders
      where orders.customer_id = v_customer_id
        and orders.coupon_code = v_coupon.code
        and orders.status not in ('rejected', 'cancelled')
    ) then
      raise exception 'You have already used %', v_coupon.code using detail = 'COUPON_INVALID';
    end if;
  end if;
  if length(v_notes) > 500 then
    raise exception 'The note is too long' using detail = 'INVALID_ORDER';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array'
    or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'Your cart is empty' using detail = 'EMPTY_ORDER';
  end if;
  -- Orders hold stock, so one person cannot keep opening more of them.
  if (
    select count(*) from public.orders
    where orders.customer_id = v_customer_id and orders.status = 'pending'
  ) >= 10 then
    raise exception 'You have too many orders waiting. Please wait for the shop to reply.'
      using detail = 'TOO_MANY_ORDERS';
  end if;

  select count(distinct item ->> 'variant_id') into v_wanted
  from jsonb_array_elements(p_items) as item;

  -- Always the same order, so two orders with the same items cannot block each other.
  for v_line in
    select
      product_variants.id, product_variants.label,
      greatest(
        product_variants.stock_quantity - public.expired_units(product_variants.id), 0
      ) as stock_quantity,
      products.name, wanted.quantity,
      case when public.sells_in_bulk(business_profiles.business_type) then public.bulk_step(
        product_variants.carton_quantity, product_variants.pack_quantity,
        product_variants.weight_value, product_variants.weight_unit, product_variants.is_loose
      ) else 1 end as step
    from (
      select (item ->> 'variant_id')::uuid as variant_id, sum((item ->> 'quantity')::integer) as quantity
      from jsonb_array_elements(p_items) as item
      group by 1
    ) as wanted
    join public.product_variants on product_variants.id = wanted.variant_id
    join public.products on products.id = product_variants.product_id
    join public.business_profiles on business_profiles.id = product_variants.business_id
    where product_variants.is_active
      and products.is_active
      and business_profiles.approval_status = 'approved'
      and public.can_buy_from(business_profiles.id)
    order by product_variants.id
    for update of product_variants
  loop
    v_found := v_found + 1;
    if v_line.quantity is null or v_line.quantity <= 0 then
      raise exception 'Quantities must be greater than zero' using detail = 'INVALID_QUANTITY';
    end if;
    if v_line.step is null then
      raise exception '% (%) is not sold online', v_line.name, v_line.label
        using detail = 'ITEM_UNAVAILABLE';
    end if;
    if v_line.quantity % v_line.step <> 0 then
      raise exception '% (%) is sold only in lots of %', v_line.name, v_line.label, v_line.step
        using detail = 'INVALID_QUANTITY';
    end if;
    if v_line.quantity > v_line.stock_quantity then
      raise exception '% (%) has only % left', v_line.name, v_line.label, floor(v_line.stock_quantity)
        using detail = 'INSUFFICIENT_STOCK';
    end if;
  end loop;
  if v_found <> v_wanted then
    raise exception 'An item in your cart is no longer sold' using detail = 'ITEM_UNAVAILABLE';
  end if;

  perform set_config('app.placing_order', 'on', true);
  for v_shop in
    select
      product_variants.business_id,
      sum(round(product_variants.price_rupees * wanted.quantity, 2)) as subtotal
    from (
      select (item ->> 'variant_id')::uuid as variant_id, sum((item ->> 'quantity')::integer) as quantity
      from jsonb_array_elements(p_items) as item
      group by 1
    ) as wanted
    join public.product_variants on product_variants.id = wanted.variant_id
    group by 1
    -- The biggest order carries the tip and the coupon's discount.
    order by 2 desc, 1
  loop
    v_coupon_here := v_coupon.code is not null and v_shop.subtotal >= v_coupon.min_subtotal;
    v_delivery := case when v_coupon_here and v_coupon.free_delivery then 0
      else public.order_delivery_charge(v_shop.subtotal, p_fulfillment) end;
    v_discount := case when v_coupon_here and not v_coupon_used
      then least(v_coupon.discount, v_shop.subtotal) else 0 end;
    v_order_total := v_shop.subtotal - v_discount + v_delivery + public.order_handling_fee() + v_tip;
    insert into public.orders (
      customer_id, business_id, status, fulfillment_type, payment_method, payment_status,
      subtotal, delivery_charge, handling_fee, tip_amount, discount_amount, total_amount,
      coupon_code, delivery_slot,
      customer_name, customer_phone, delivery_address, customer_notes, idempotency_key
    )
    values (
      v_customer_id, v_shop.business_id, 'pending', p_fulfillment, 'cod', 'unpaid',
      v_shop.subtotal,
      v_delivery, public.order_handling_fee(), v_tip, v_discount, v_order_total,
      case when v_coupon_here then v_coupon.code end,
      case when p_fulfillment = 'delivery' then p_slot end,
      v_name, p_phone, case when p_fulfillment = 'delivery' then v_address end, v_notes,
      p_request_id::text || ':' || v_customer_id::text || ':' || v_shop.business_id::text
    )
    returning id into v_order_id;

    insert into public.order_items (
      order_id, product_id, variant_id, product_name, variant_label,
      unit_price, quantity, total_price, bulk_note
    )
    select
      v_order_id, products.id, product_variants.id, products.name, product_variants.label,
      product_variants.price_rupees, wanted.quantity,
      round(product_variants.price_rupees * wanted.quantity, 2),
      case when public.sells_in_bulk(business_profiles.business_type) then public.bulk_note(
        wanted.quantity, product_variants.carton_quantity, product_variants.is_loose
      ) end
    from (
      select (item ->> 'variant_id')::uuid as variant_id, sum((item ->> 'quantity')::integer) as quantity
      from jsonb_array_elements(p_items) as item
      group by 1
    ) as wanted
    join public.product_variants on product_variants.id = wanted.variant_id
    join public.products on products.id = product_variants.product_id
    join public.business_profiles on business_profiles.id = product_variants.business_id
    where product_variants.business_id = v_shop.business_id;

    v_order_ids := v_order_ids || v_order_id;
    v_total := v_total + v_order_total;
    v_coupon_used := v_coupon_used or v_coupon_here;
    v_tip := 0;
  end loop;
  perform set_config('app.placing_order', '', true);

  if v_coupon.code is not null and not v_coupon_used then
    raise exception '% needs a bigger order from one shop', v_coupon.code
      using detail = 'COUPON_INVALID';
  end if;
  if v_total is distinct from p_expected_total then
    raise exception 'A price changed. Check your cart and try again.' using detail = 'PRICE_CHANGED';
  end if;

  perform public.change_order_stock(order_items.variant_id, -order_items.quantity, 'SALE')
  from public.order_items
  where order_items.order_id = any (v_order_ids);

  return v_order_ids;
end;
$$;


revoke execute on function public.expiry_batch(date) from public, anon, authenticated;
revoke execute on function public.expired_units(uuid) from public, anon, authenticated;
revoke execute on function public.put_expiry_lot(uuid, date, numeric)
  from public, anon, authenticated;
revoke execute on function public.settle_expiry_lots() from public, anon, authenticated;
revoke execute on function public.add_expiry_lot(uuid, date, numeric) from public, anon;
revoke execute on function public.set_expiry_lot(uuid, numeric, boolean) from public, anon;
grant execute on function public.add_expiry_lot(uuid, date, numeric) to authenticated;
grant execute on function public.set_expiry_lot(uuid, numeric, boolean) to authenticated;

commit;

notify pgrst, 'reload schema';
