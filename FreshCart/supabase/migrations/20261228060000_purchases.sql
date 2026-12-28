-- Purchases: what the shop buys from its suppliers. Saving one adds the stock and updates the
-- buying prices. Needs 20261228050000_buying_price.sql. Safe to run more than once.
begin;

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.business_profiles (id) on delete cascade,
  name text not null,
  phone text,
  gstin text,
  created_at timestamptz not null default now()
);
create unique index if not exists suppliers_business_name_idx
  on public.suppliers (business_id, lower(name));

create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.business_profiles (id) on delete cascade,
  -- Made by the page, so sending the same purchase twice saves it once.
  request_id uuid not null,
  supplier_id uuid not null references public.suppliers (id),
  -- Copied, like the items, so an old bill stays as it was.
  supplier_name text not null,
  bill_number text,
  bill_date date not null,
  -- Each with its quantity, cost (of one, GST included), gst, total and previous_cost.
  items jsonb not null,
  unit_count integer not null,
  -- Already part of total_rupees.
  gst_rupees numeric(12, 2) not null,
  total_rupees numeric(12, 2) not null,
  is_paid boolean not null,
  cancelled_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists purchases_request_idx
  on public.purchases (business_id, request_id);
create unique index if not exists purchases_bill_number_idx
  on public.purchases (supplier_id, upper(bill_number)) where cancelled_at is null;
create index if not exists purchases_business_date_idx
  on public.purchases (business_id, bill_date desc, created_at desc);

-- A shop can only read its own rows. Every change goes through the functions below.
alter table public.suppliers enable row level security;
alter table public.purchases enable row level security;
revoke all on public.suppliers from anon, authenticated;
revoke all on public.purchases from anon, authenticated;
grant select on public.suppliers to authenticated;
grant select on public.purchases to authenticated;
drop policy if exists "Businesses can read their own suppliers" on public.suppliers;
create policy "Businesses can read their own suppliers"
  on public.suppliers for select to authenticated
  using (business_id = (select public.inventory_business_id()));
drop policy if exists "Businesses can read their own purchases" on public.purchases;
create policy "Businesses can read their own purchases"
  on public.purchases for select to authenticated
  using (business_id = (select public.inventory_business_id()));

-- The signed-in shop, holding its purchases until the transaction ends.
create or replace function public.lock_own_purchases()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.inventory_business_id();
begin
  if v_business_id is null then
    raise exception 'Only business accounts can use purchases' using detail = 'NOT_A_BUSINESS';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('purchase:' || v_business_id::text, 0));
  return v_business_id;
end;
$$;

-- Saves a supplier's bill: adds its items to the stock and updates their buying prices, or does
-- nothing if any part is wrong. p_items has the variant_id, quantity and price of one; the prices
-- include GST or not, as on the bill.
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
    where coalesce((item ->> 'quantity')::numeric, 0) not between 1 and 99999
      or (item ->> 'quantity')::numeric % 1 <> 0
      or coalesce((item ->> 'price')::numeric, 0) not between 0.01 and 999999
  ) or (
    select count(distinct item ->> 'variant_id') from jsonb_array_elements(p_items) as item
  ) <> jsonb_array_length(p_items) then
    raise exception 'Every item needs a quantity and a price' using detail = 'INVALID_QUANTITY';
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
    )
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
      amounts.quantity,
      amounts.amount,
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
        (entry.item ->> 'quantity')::integer as quantity,
        round((entry.item ->> 'price')::numeric, 2) * (entry.item ->> 'quantity')::integer as amount,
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
    v_items, sum((item ->> 'quantity')::integer), sum((item ->> 'gst')::numeric),
    sum((item ->> 'total')::numeric), coalesce(p_is_paid, false)
  from jsonb_array_elements(v_items) as item
  returning * into v_purchase;

  -- Always the same order as a sale, so the two cannot block each other.
  for v_line in
    select (item ->> 'variant_id')::uuid as variant_id, (item ->> 'quantity')::integer as quantity,
      (item ->> 'cost')::numeric as cost
    from jsonb_array_elements(v_items) as item
    order by 1
  loop
    update public.product_variants set cost_rupees = v_line.cost
    where product_variants.id = v_line.variant_id;
    v_changes := v_changes || jsonb_build_array(
      public.adjust_variant_stock(v_line.variant_id, v_line.quantity, 'RESTOCK')
    );
  end loop;

  return jsonb_build_object('purchase', to_jsonb(v_purchase) - 'business_id', 'changes', v_changes);
end;
$$;

create or replace function public.set_purchase_paid(p_purchase_id uuid, p_is_paid boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.purchases set is_paid = p_is_paid
  where purchases.id = p_purchase_id
    and purchases.business_id = public.inventory_business_id()
    and purchases.cancelled_at is null;
  if not found then
    raise exception 'This purchase was not found' using detail = 'NOT_FOUND';
  end if;
end;
$$;

-- For a purchase entered by mistake: takes its items out of stock again, all or none, and puts
-- back the buying prices that nothing has changed since.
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
    select (item ->> 'variant_id')::uuid as variant_id, (item ->> 'quantity')::integer as quantity,
      (item ->> 'cost')::numeric as cost, (item ->> 'previous_cost')::numeric as previous_cost,
      item ->> 'name' as name, item ->> 'label' as label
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
    v_changes := v_changes || jsonb_build_array(
      public.adjust_variant_stock(v_line.variant_id, -v_line.quantity, 'ADJUSTMENT')
    );
  end loop;

  update public.purchases set cancelled_at = now() where purchases.id = v_purchase.id;
  return v_changes;
end;
$$;

-- This month's purchases, and everything still to pay.
create or replace function public.get_purchase_totals()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with own as (
    select *, date_trunc('month', purchases.bill_date)
      = date_trunc('month', now() at time zone 'Asia/Kolkata') as this_month
    from public.purchases
    where purchases.business_id = public.inventory_business_id()
      and purchases.cancelled_at is null
  )
  select jsonb_build_object(
    'month_count', count(*) filter (where own.this_month),
    'month_total', coalesce(sum(own.total_rupees) filter (where own.this_month), 0),
    'month_gst', coalesce(sum(own.gst_rupees) filter (where own.this_month), 0),
    'due_count', count(*) filter (where not own.is_paid),
    'due_total', coalesce(sum(own.total_rupees) filter (where not own.is_paid), 0)
  )
  from own;
$$;

revoke execute on function public.lock_own_purchases() from public, anon, authenticated;
revoke execute on function public.save_purchase(uuid, text, text, text, text, date, boolean, jsonb, boolean) from public, anon;
revoke execute on function public.set_purchase_paid(uuid, boolean) from public, anon;
revoke execute on function public.cancel_purchase(uuid) from public, anon;
revoke execute on function public.get_purchase_totals() from public, anon;
grant execute on function public.save_purchase(uuid, text, text, text, text, date, boolean, jsonb, boolean) to authenticated;
grant execute on function public.set_purchase_paid(uuid, boolean) to authenticated;
grant execute on function public.cancel_purchase(uuid) to authenticated;
grant execute on function public.get_purchase_totals() to authenticated;

commit;

notify pgrst, 'reload schema';
