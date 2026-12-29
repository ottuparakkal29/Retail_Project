-- Buying in cartons and selling only in cartons:
--   * a purchase can have the price of a carton while its packs go into stock one by one;
--   * a manufacturer's online shop is only for other shops, and only for cartons and sacks.
-- Needs 20261229010000_repacking.sql. Safe to run more than once.
begin;

-- A carton can now have a size without a barcode, and a loose item the kg in its sack.
alter table public.product_variants drop constraint if exists product_variants_carton_check;
alter table public.product_variants add constraint product_variants_carton_check check (
  (carton_quantity is null or carton_quantity between 2 and 10000)
  and (carton_barcode is null
    or (public.is_gtin(carton_barcode) and carton_quantity is not null))
);

-- For example "2 cartons of 50". Only on orders from a manufacturer.
alter table public.order_items add column if not exists bulk_note text;

create or replace function public.sells_in_bulk(p_business_type text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select lower(btrim(coalesce(p_business_type, ''))) = 'manufacturer';
$$;

-- How many of an item are sold together to shops: a full carton, a full sack, or 1 for something
-- that is big by itself. Null when it is too small to be sold in bulk. The app has the same rule.
create or replace function public.bulk_step(
  p_carton_quantity integer,
  p_pack_quantity integer,
  p_weight_value numeric,
  p_weight_unit text,
  p_is_loose boolean
)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when p_is_loose then case when p_carton_quantity >= 10 then p_carton_quantity end
    when p_carton_quantity is not null then p_carton_quantity
    when p_pack_quantity > 1 then 1
    when coalesce(
      public.weight_in_kg(p_weight_value, p_weight_unit),
      p_weight_value * case p_weight_unit when 'l' then 1 when 'ml' then 0.001 end
    ) >= 10 then 1
  end;
$$;

create or replace function public.bulk_note(
  p_quantity numeric,
  p_carton_quantity integer,
  p_is_loose boolean
)
returns text
language sql
immutable
set search_path = ''
as $$
  select trim_scale(p_quantity / p_carton_quantity)
    || case when p_is_loose then ' sack' else ' carton' end
    || case when p_quantity = p_carton_quantity then '' else 's' end
    || ' of ' || p_carton_quantity
    || case when p_is_loose then ' kg' else '' end;
$$;

-- Anyone can buy from a retailer or a wholesaler. From a manufacturer only an approved shop that
-- sells on can, and the manufacturer sees its own shop.
create or replace function public.can_buy_from(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_profiles as seller
    left join public.business_profiles as buyer on buyer.id = public.inventory_business_id()
    where seller.id = p_business_id
      and (
        not public.sells_in_bulk(seller.business_type)
        or buyer.id = seller.id
        or (
          buyer.approval_status = 'approved'
          and lower(btrim(buyer.business_type)) in ('retailer', 'wholesaler', 'distributor')
        )
      )
  );
$$;

-- As before, and a distributor cannot change the codes of a factory's items either.
create or replace function public.check_variant_codes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Made by this app: 200..., a carton code made from one, or FC-...
  v_made constant text := '^(2[0-9]{12}|[0-9]2[0-9]{12}|FC-.*)$';
begin
  if new.carton_barcode = new.barcode_value or exists (
    select 1 from public.product_variants as other
    where other.business_id = new.business_id
      and other.id <> new.id
      and (
        upper(btrim(other.barcode_value)) = new.carton_barcode
        or other.carton_barcode in (new.carton_barcode, btrim(new.barcode_value))
      )
  ) then
    raise exception 'That barcode is already used by another item or carton in your shop'
      using detail = 'BARCODE_TAKEN';
  end if;

  if not exists (
    select 1 from public.business_profiles
    where business_profiles.id = new.business_id
      and lower(btrim(business_profiles.business_type)) in ('wholesaler', 'distributor')
  ) then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.is_branded and (
    not new.is_branded
    or new.barcode_value is distinct from old.barcode_value
    or (old.carton_barcode is not null
      and new.carton_barcode is distinct from old.carton_barcode)
  ) then
    raise exception 'This is a branded item. Only its factory can change its barcode.'
      using detail = 'BRANDED_LOCKED';
  end if;
  -- The factory may use such a code itself; then its item has the same one.
  if new.is_branded and (
    (upper(btrim(new.barcode_value)) ~ v_made and not exists (
      select 1 from public.product_variants as factory
      where factory.business_id <> new.business_id
        and upper(btrim(factory.barcode_value)) = upper(btrim(new.barcode_value))
    ))
    or (new.carton_barcode ~ v_made and not exists (
      select 1 from public.product_variants as factory
      where factory.business_id <> new.business_id
        and factory.carton_barcode = new.carton_barcode
    ))
  ) then
    raise exception 'Scan the barcode that is printed on a branded item. You cannot make one for it.'
      using detail = 'BRANDED_NEEDS_FACTORY_CODE';
  end if;
  return new;
end;
$$;

-- As before, but a carton can have a size without a barcode.
create or replace function public.set_variant_codes(
  p_variant_id uuid,
  p_barcode text,
  p_carton_barcode text,
  p_carton_quantity integer,
  p_shelf_life_days integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_barcode text := btrim(coalesce(p_barcode, ''));
  v_carton text := nullif(btrim(p_carton_barcode), '');
  v_variant public.product_variants;
begin
  if v_barcode !~ '^[ -~]{3,36}$' then
    raise exception 'A barcode has 3 to 36 letters and numbers' using detail = 'INVALID_BARCODE';
  end if;
  if v_carton is not null and not public.is_gtin(v_carton) then
    raise exception 'A carton barcode has 13 or 14 digits. This one is not right.'
      using detail = 'INVALID_BARCODE';
  end if;
  if (v_carton is not null and p_carton_quantity is null)
    or p_carton_quantity not between 2 and 10000 then
    raise exception 'Enter how many are inside the carton, 2 to 10000'
      using detail = 'INVALID_QUANTITY';
  end if;
  if p_shelf_life_days not between 1 and 3650 then
    raise exception 'The days it stays good must be 1 to 3650' using detail = 'INVALID_QUANTITY';
  end if;

  update public.product_variants
  set
    barcode_value = v_barcode,
    barcode_format = case
      when v_barcode = product_variants.barcode_value then product_variants.barcode_format
      when length(v_barcode) = 13 and public.is_gtin(v_barcode) then 'EAN13'
      else 'CODE128'
    end,
    carton_barcode = v_carton,
    carton_quantity = p_carton_quantity,
    shelf_life_days = p_shelf_life_days,
    updated_at = now()
  where product_variants.id = p_variant_id
    and product_variants.business_id = public.inventory_business_id()
  returning * into v_variant;
  if not found then
    raise exception 'This item was not found in your shop' using detail = 'NOT_FOUND';
  end if;
  return to_jsonb(v_variant);
end;
$$;

-- As before, but an item can have price_for: its price is then for a carton of that many.
-- With is_total the price is for all of it together, like 100 kg of loose goods.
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

-- As before, but only what this customer may buy, and a manufacturer's items only in bulk.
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
        'stock', product_variants.stock_quantity,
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

-- As before, but without the manufacturers for someone who is not a shop.
create or replace function public.get_customer_shops()
returns table (
  id uuid,
  name text,
  type text,
  district text,
  taluk text,
  village text,
  product_count integer,
  is_linked boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select
      profiles.id,
      -- Bills keep the 10 digits only; a profile may also have a country code or spaces.
      substring(
        regexp_replace(profiles.phone, '[\s()+-]', '', 'g') from '^(?:91|0)?(\d{10})$'
      ) as phone
    from public.profiles
    where profiles.id = auth.uid()
  ),
  linked as (
    select customer_shops.business_id
    from public.customer_shops
    join me on me.id = customer_shops.customer_id
    union
    select sales.business_id
    from public.sales
    join me on me.phone = sales.customer_phone
    union
    select orders.business_id
    from public.orders
    join me on me.id = orders.customer_id
  )
  select
    business_profiles.id,
    business_profiles.business_name,
    business_profiles.business_type,
    business_profiles.district,
    business_profiles.taluk,
    business_profiles.village,
    (
      select count(*)::integer
      from public.products
      where products.business_id = business_profiles.id
        and products.is_active
        and exists (
          select 1
          from public.product_variants
          where product_variants.product_id = products.id
            and product_variants.is_active
            and (
              not public.sells_in_bulk(business_profiles.business_type)
              or public.bulk_step(
                product_variants.carton_quantity, product_variants.pack_quantity,
                product_variants.weight_value, product_variants.weight_unit, product_variants.is_loose
              ) is not null
            )
        )
    ) as product_count,
    (
      business_profiles.user_id = me.id
      or exists (select 1 from linked where linked.business_id = business_profiles.id)
    ) as is_linked
  from public.business_profiles
  cross join me
  where business_profiles.approval_status = 'approved'
    and public.can_buy_from(business_profiles.id)
  order by is_linked desc, product_count desc, business_profiles.business_name, business_profiles.id;
$$;

create or replace function public.add_customer_shop(p_business_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.profiles where profiles.id = auth.uid()) then
    raise exception 'Sign in to choose a shop';
  end if;
  if not exists (
    select 1
    from public.business_profiles
    where business_profiles.id = p_business_id
      and business_profiles.approval_status = 'approved'
      and public.can_buy_from(business_profiles.id)
  ) then
    raise exception 'This shop is not open on FreshCart';
  end if;
  insert into public.customer_shops (customer_id, business_id)
  values (auth.uid(), p_business_id)
  on conflict do nothing;
end;
$$;

-- As before, but a manufacturer sells only to shops, and only full cartons and sacks.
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
      product_variants.id, product_variants.label, product_variants.stock_quantity,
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

revoke execute on function public.sells_in_bulk(text) from public, anon, authenticated;
revoke execute on function public.bulk_step(integer, integer, numeric, text, boolean)
  from public, anon, authenticated;
revoke execute on function public.bulk_note(numeric, integer, boolean)
  from public, anon, authenticated;
revoke execute on function public.can_buy_from(uuid) from public, anon, authenticated;

commit;

notify pgrst, 'reload schema';
