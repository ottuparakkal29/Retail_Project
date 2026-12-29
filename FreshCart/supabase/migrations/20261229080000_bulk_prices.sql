-- Bulk prices, the supplier's discount on a purchase, and details of a scanned barcode.
-- Needs 20261229070000_imported_product_images.sql. Safe to run more than once. Adds two empty
-- columns and changes no access rule.
begin;

-- [{"min_qty": 250, "unit_price": 60}]: from 250 of this item on, one costs 60, with GST like
-- price_rupees. For 5 cartons of 50 at 3000 each. Counted in the item itself and not in cartons, so
-- another carton size does not change what is paid.
alter table public.product_variants add column if not exists bulk_tiers jsonb;
-- What one usually costs, when unit_price is a bulk price.
alter table public.order_items add column if not exists standard_unit_price numeric;

-- 1. Bulk prices.
create or replace function public.clean_bulk_tiers(p_tiers jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_tiers jsonb;
begin
  if p_tiers is null or p_tiers in ('null'::jsonb, '[]'::jsonb) then
    return null;
  end if;
  if jsonb_typeof(p_tiers) <> 'array' or jsonb_array_length(p_tiers) > 5 or exists (
    select 1 from jsonb_array_elements(p_tiers) as tier
    where coalesce((tier ->> 'min_qty')::numeric, 0) not between 2 and 1000000
      or (tier ->> 'min_qty')::numeric % 1 <> 0
      or coalesce(round((tier ->> 'unit_price')::numeric, 6), 0) not between 0.01 and 999999
  ) or (
    select count(distinct (tier ->> 'min_qty')::numeric) from jsonb_array_elements(p_tiers) as tier
  ) <> jsonb_array_length(p_tiers) then
    raise exception 'Every bulk price needs its own quantity and a price'
      using detail = 'INVALID_BULK_PRICE';
  end if;
  select jsonb_agg(
    jsonb_build_object(
      'min_qty', (tier ->> 'min_qty')::integer,
      'unit_price', trim_scale(round((tier ->> 'unit_price')::numeric, 6))
    )
    order by (tier ->> 'min_qty')::integer
  )
  into v_tiers
  from jsonb_array_elements(p_tiers) as tier;
  return v_tiers;
end;
$$;

-- What one costs when this many are bought. Never more than the usual price. The cart works it out
-- the same way.
create or replace function public.bulk_price(p_price numeric, p_tiers jsonb, p_quantity numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select least(p_price, (
    select min((tier ->> 'unit_price')::numeric)
    from jsonb_array_elements(p_tiers) as tier
    where (tier ->> 'min_qty')::numeric <= p_quantity
  ));
$$;

create or replace function public.set_bulk_tiers(p_variant_id uuid, p_tiers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_variant public.product_variants;
begin
  update public.product_variants
  set bulk_tiers = public.clean_bulk_tiers(p_tiers), updated_at = now()
  where product_variants.id = p_variant_id
    and product_variants.business_id = public.inventory_business_id()
  returning * into v_variant;
  if not found then
    raise exception 'This item was not found in your shop' using detail = 'NOT_FOUND';
  end if;
  return to_jsonb(v_variant);
end;
$$;

create or replace function public.create_product_with_gst(p_product jsonb, p_variants jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product_id uuid := public.create_product_with_variants(p_product, p_variants);
begin
  update public.product_variants
  set
    pack_quantity = coalesce((item ->> 'pack_quantity')::integer, product_variants.pack_quantity),
    cost_rupees = round((item ->> 'cost_rupees')::numeric, 2),
    carton_barcode = nullif(btrim(item ->> 'carton_barcode'), ''),
    carton_quantity = (item ->> 'carton_quantity')::integer,
    is_branded = coalesce((item ->> 'is_branded')::boolean, false),
    is_loose = coalesce((item ->> 'is_loose')::boolean, false),
    shelf_life_days = (item ->> 'shelf_life_days')::integer,
    bulk_tiers = public.clean_bulk_tiers(item -> 'bulk_tiers')
  from jsonb_array_elements(p_variants) as item
  where product_variants.product_id = v_product_id
    and product_variants.barcode_value = btrim(item ->> 'barcode_value');

  perform public.link_packs(
    (item ->> 'bulk_variant_id')::uuid, array[product_variants.id], true
  )
  from jsonb_array_elements(p_variants) as item
  join public.product_variants
    on product_variants.product_id = v_product_id
    and product_variants.barcode_value = btrim(item ->> 'barcode_value')
  where item ->> 'bulk_variant_id' is not null;

  perform public.set_product_gst(
    v_product_id, p_product ->> 'hsn_code', (p_product ->> 'is_tax_inclusive')::boolean
  );
  perform public.copy_product_images(public.inventory_business_id(), array[v_product_id]);
  return v_product_id;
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
        'tiers', product_variants.bulk_tiers,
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
      and product_variants.price_rupees > 0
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
      and product_variants.price_rupees > 0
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
      sum(round(public.bulk_price(
        product_variants.price_rupees, product_variants.bulk_tiers, wanted.quantity
      ) * wanted.quantity, 2)) as subtotal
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
      unit_price, quantity, total_price, bulk_note, standard_unit_price
    )
    select
      v_order_id, products.id, product_variants.id, products.name, product_variants.label,
      round(paid.unit_price, 2), wanted.quantity,
      round(paid.unit_price * wanted.quantity, 2),
      case when public.sells_in_bulk(business_profiles.business_type) then public.bulk_note(
        wanted.quantity, product_variants.carton_quantity, product_variants.is_loose
      ) end,
      case when paid.unit_price < product_variants.price_rupees
        then product_variants.price_rupees end
    from (
      select (item ->> 'variant_id')::uuid as variant_id, sum((item ->> 'quantity')::integer) as quantity
      from jsonb_array_elements(p_items) as item
      group by 1
    ) as wanted
    join public.product_variants on product_variants.id = wanted.variant_id
    join public.products on products.id = product_variants.product_id
    join public.business_profiles on business_profiles.id = product_variants.business_id
    cross join lateral (
      select public.bulk_price(
        product_variants.price_rupees, product_variants.bulk_tiers, wanted.quantity
      ) as unit_price
    ) as paid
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

-- 2. A scanned bill also has the usual price, and a purchase keeps the discount.
create or replace function public.read_shared_bill(p_code uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.inventory_business_id();
  v_sale public.sales;
  v_order public.orders;
  v_seller public.business_profiles;
  v_number text;
  v_created_at timestamptz;
  v_total numeric;
  v_lines jsonb;
  v_items jsonb;
  v_name text;
  v_phone text;
  v_gstin text;
begin
  if v_business_id is null then
    raise exception 'Only business accounts can scan bills' using detail = 'NOT_A_BUSINESS';
  end if;

  select * into v_sale from public.sales where sales.id = p_code;
  if found then
    v_number := coalesce(v_sale.bill_number, 'BILL-' || upper(left(v_sale.id::text, 8)));
    v_created_at := v_sale.created_at;
    v_total := v_sale.total_rupees - (
      select coalesce(sum(refunds.amount_rupees), 0) from public.refunds
      where refunds.sale_id = v_sale.id
    );
    -- Without what was returned.
    select jsonb_agg(
      jsonb_build_object(
        'variant_id', sold.item ->> 'variant_id',
        'name', sold.item ->> 'name',
        'label', sold.item ->> 'label',
        'quantity', (sold.item ->> 'quantity')::integer - back.quantity,
        'standard', (sold.item ->> 'price')::numeric,
        'amount', (sold.item ->> 'price')::numeric * (sold.item ->> 'quantity')::integer
          - coalesce((sold.item ->> 'discount')::numeric, 0) - back.amount,
        'gst_rate', (sold.item ->> 'gst_rate')::numeric,
        'hsn_code', sold.item ->> 'hsn_code'
      )
      order by sold.position
    )
    into v_lines
    from jsonb_array_elements(v_sale.items) with ordinality as sold (item, position)
    cross join lateral (
      select
        coalesce(sum((returned.item ->> 'quantity')::integer), 0) as quantity,
        coalesce(sum((returned.item ->> 'amount')::numeric), 0) as amount
      from public.refunds, jsonb_array_elements(refunds.items) as returned (item)
      where refunds.sale_id = v_sale.id
        and returned.item ->> 'variant_id' = sold.item ->> 'variant_id'
    ) as back
    where (sold.item ->> 'quantity')::integer > back.quantity;
    if v_lines is null then
      raise exception 'Everything on this bill was returned' using detail = 'NOTHING_LEFT';
    end if;
  else
    select * into v_order from public.orders where orders.id = p_code;
    if not found then
      raise exception 'This bill was not found' using detail = 'NOT_FOUND';
    end if;
    if v_order.status in ('rejected', 'cancelled') then
      raise exception 'This order was cancelled' using detail = 'CANCELLED';
    end if;
    if v_order.status = 'pending' then
      raise exception 'The shop has not accepted this order yet' using detail = 'NOT_ACCEPTED';
    end if;
    v_number := v_order.order_number;
    v_created_at := v_order.created_at;
    v_total := v_order.total_amount - (
      select coalesce(sum(refunds.amount_rupees), 0) from public.refunds
      where refunds.order_id = v_order.id
    );
    -- Without what was returned for money.
    select jsonb_agg(
      jsonb_build_object(
        'variant_id', order_items.variant_id,
        'name', order_items.product_name,
        'label', order_items.variant_label,
        'quantity', order_items.quantity::integer - back.quantity,
        'standard', coalesce(order_items.standard_unit_price, order_items.unit_price),
        -- The coupon is shared between the items.
        'amount', order_items.total_price * (1 - v_order.discount_amount
          / nullif(greatest(v_order.subtotal, v_order.discount_amount), 0)) - back.amount,
        'gst_rate', order_items.gst_rate,
        'hsn_code', order_items.hsn_code
      )
      order by order_items.created_at, order_items.id
    )
    into v_lines
    from public.order_items
    cross join lateral (
      select
        coalesce(sum((returned.item ->> 'quantity')::integer), 0) as quantity,
        coalesce(sum((returned.item ->> 'amount')::numeric), 0) as amount
      from public.refunds, jsonb_array_elements(refunds.items) as returned (item)
      where refunds.order_id = v_order.id
        and returned.item ->> 'order_item_id' = order_items.id::text
    ) as back
    where order_items.order_id = v_order.id and order_items.quantity::integer - back.quantity >= 1;
    if v_lines is null and exists (
      select 1 from public.refunds where refunds.order_id = v_order.id
    ) then
      raise exception 'Everything on this bill was returned' using detail = 'NOTHING_LEFT';
    end if;
  end if;

  select * into v_seller from public.business_profiles
  where business_profiles.id = coalesce(v_sale.business_id, v_order.business_id);
  if v_seller.id = v_business_id then
    raise exception 'This is your own bill. The shop that bought from you scans it.'
      using detail = 'OWN_BILL';
  end if;
  -- As save_purchase wants them; anything else is left empty.
  v_name := left(btrim(regexp_replace(v_seller.business_name, '\s+', ' ', 'g')), 100);
  v_phone := right(regexp_replace(coalesce(v_seller.contact_phone, ''), '\D', '', 'g'), 10);
  v_gstin := upper(btrim(coalesce(v_seller.gstin, '')));

  select jsonb_agg(
    jsonb_build_object(
      'seller_variant_id', line.item ->> 'variant_id',
      'seller_product_id', products.id,
      -- The shop's own item, when it chose one before.
      'variant_id', links.variant_id,
      'name', line.item ->> 'name',
      'label', coalesce(nullif(line.item ->> 'label', ''), packs.label, 'Pack'),
      'barcode', packs.barcode_value,
      'barcode_format', packs.barcode_format,
      'weight_value', packs.weight_value,
      'weight_unit', packs.weight_unit,
      'pack_quantity', coalesce(packs.pack_quantity, 1),
      'carton_barcode', packs.carton_barcode,
      'carton_quantity', packs.carton_quantity,
      'shelf_life_days', packs.shelf_life_days,
      'is_loose', coalesce(packs.is_loose, false),
      'category', categories.name,
      'gst_rate', (line.item ->> 'gst_rate')::numeric,
      'hsn_code', line.item ->> 'hsn_code',
      'quantity', (line.item ->> 'quantity')::integer,
      -- What was paid for one, with GST and after discounts.
      'price', round((line.item ->> 'amount')::numeric / (line.item ->> 'quantity')::integer, 2),
      -- The seller's usual price of one, with GST and before discounts.
      'standard_price', round((line.item ->> 'standard')::numeric, 2)
    )
    order by line.position
  )
  into v_items
  from jsonb_array_elements(v_lines) with ordinality as line (item, position)
  left join public.product_variants as packs on packs.id = (line.item ->> 'variant_id')::uuid
  left join public.products on products.id = packs.product_id
  left join public.categories on categories.id = products.category_id
  left join public.purchase_item_links as links
    on links.business_id = v_business_id
    and links.seller_variant_id = (line.item ->> 'variant_id')::uuid;

  return jsonb_build_object(
    'bill_number', v_number,
    'bill_date', (v_created_at at time zone 'Asia/Kolkata')::date,
    'total', v_total,
    'seller_name', v_name,
    'seller_phone', case when v_phone ~ '^[0-9]{10}$' then v_phone end,
    'seller_gstin', case
      when v_gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]{3}$' then v_gstin
    end,
    'is_saved', exists (
      select 1 from public.purchases
      where purchases.business_id = v_business_id
        and lower(purchases.supplier_name) = lower(v_name)
        and upper(purchases.bill_number) = upper(v_number)
        and purchases.cancelled_at is null
    ),
    'items', coalesce(v_items, '[]'::jsonb)
  );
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
      or coalesce((item ->> 'discount')::numeric, 0) < 0
      or round((item ->> 'price')::numeric, 2)
        - round(coalesce((item ->> 'discount')::numeric, 0), 2) < 0.01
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
    end || case
      -- What the supplier took off the usual price, with GST.
      when line.usual_total > line.total
        then jsonb_build_object('discount', line.usual_total - line.total)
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
      end as total,
      case
        when p_prices_with_gst then amounts.usual_amount
        else round(amounts.usual_amount * (100 + amounts.rate) / 100, 2)
      end as usual_total
    from jsonb_array_elements(p_items) with ordinality as entry (item, position)
    join public.product_variants on product_variants.id = (entry.item ->> 'variant_id')::uuid
    join public.products on products.id = product_variants.product_id
    left join public.hsn_master on hsn_master.hsn_code = products.hsn_code
    cross join lateral (
      select
        trim_scale((entry.item ->> 'quantity')::numeric) as quantity,
        coalesce((entry.item ->> 'price_for')::integer, 1) as price_for,
        round(
          (
            round((entry.item ->> 'price')::numeric, 2)
              - round(coalesce((entry.item ->> 'discount')::numeric, 0), 2)
          ) * times.price_count,
          2
        ) as amount,
        round(round((entry.item ->> 'price')::numeric, 2) * times.price_count, 2) as usual_amount,
        coalesce(hsn_master.gst_rate, 0) as rate
      from (
        -- How many times the price is paid.
        select case
          when (entry.item ->> 'is_total')::boolean then 1
          else (entry.item ->> 'quantity')::numeric
            / coalesce((entry.item ->> 'price_for')::integer, 1)
        end as price_count
      ) as times
    ) as amounts
    where product_variants.business_id = v_business_id and product_variants.is_active
  ) as line;
  if coalesce(jsonb_array_length(v_items), 0) <> jsonb_array_length(p_items) then
    raise exception 'An item is no longer in your shop' using detail = 'NOT_FOUND';
  end if;

  -- The same goods in the shop's other packing cost the same: 1 pack of a carton, or the carton that
  -- the packs came in. An item that is on this bill itself keeps its own price.
  select jsonb_agg(
    entry.item || case
      when other.costs is null then '{}'::jsonb
      else jsonb_build_object('also_costs', other.costs)
    end
    order by entry.position
  )
  into v_items
  from jsonb_array_elements(v_items) with ordinality as entry (item, position)
  cross join lateral (
    select jsonb_agg(jsonb_build_object(
      'variant_id', packing.id,
      'cost', greatest(round(
        (entry.item ->> 'total')::numeric / (entry.item ->> 'quantity')::numeric
          / bought.pack_quantity * packing.pack_quantity, 2
      ), 0.01),
      'previous_cost', packing.cost_rupees
    )) as costs
    from public.product_variants as bought
    join public.product_variants as packing on packing.product_id = bought.product_id
    where bought.id = (entry.item ->> 'variant_id')::uuid
      and not bought.is_loose
      and packing.is_active
      and not packing.is_loose
      and packing.weight_value = bought.weight_value
      and packing.weight_unit = bought.weight_unit
      and (
        bought.pack_quantity > 1 and packing.pack_quantity = 1
        or bought.pack_quantity = 1 and packing.pack_quantity > 1
          and packing.pack_quantity = (entry.item ->> 'price_for')::integer
      )
      and not exists (
        select 1 from jsonb_array_elements(v_items) as same
        where same ->> 'variant_id' = packing.id::text
      )
      -- With two cartons of one pack on a bill, the last one counts.
      and not exists (
        select 1 from jsonb_array_elements(v_items) with ordinality as next (item, position)
        join public.product_variants as rival
          on rival.id = (next.item ->> 'variant_id')::uuid
        where next.position > entry.position
          and rival.product_id = bought.product_id
          and rival.weight_value = bought.weight_value
          and rival.weight_unit = bought.weight_unit
          and rival.pack_quantity > 1 and bought.pack_quantity > 1
      )
  ) as other;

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
    union all
    -- Only the cost of these changes, not the stock.
    select (other ->> 'variant_id')::uuid, null, (other ->> 'cost')::numeric, null
    from jsonb_array_elements(v_items) as item,
      jsonb_array_elements(item -> 'also_costs') as other
    order by 1
  loop
    update public.product_variants set cost_rupees = v_line.cost
    where product_variants.id = v_line.variant_id;
    continue when v_line.quantity is null;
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

  update public.product_variants
  set cost_rupees = (other ->> 'previous_cost')::numeric
  from jsonb_array_elements(v_purchase.items) as item,
    jsonb_array_elements(item -> 'also_costs') as other
  where product_variants.id = (other ->> 'variant_id')::uuid
    and product_variants.business_id = v_business_id
    and product_variants.cost_rupees = (other ->> 'cost')::numeric
    -- A later purchase of either packing set it again.
    and not exists (
      select 1
      from public.purchases as later, jsonb_array_elements(later.items) as later_item
      where later.business_id = v_business_id
        and later.cancelled_at is null
        and later.created_at > v_purchase.created_at
        and later_item ->> 'variant_id' in (other ->> 'variant_id', item ->> 'variant_id')
    );

  update public.purchases set cancelled_at = now() where purchases.id = v_purchase.id;
  return v_changes;
end;
$$;

-- 3. What another approved shop, the maker first, calls the item with this barcode. Never its
-- prices or stock. The photo follows when the item is saved.
create or replace function public.lookup_global_barcode(p_barcode text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'name', products.name,
    'category', categories.name,
    'hsn_code', products.hsn_code,
    'weight_value', product_variants.weight_value,
    'weight_unit', product_variants.weight_unit,
    'pack_quantity', product_variants.pack_quantity,
    'is_loose', product_variants.is_loose,
    'shelf_life_days', product_variants.shelf_life_days,
    'image_path', products.image_path
  )
  from public.product_variants
  join public.products on products.id = product_variants.product_id
  join public.business_profiles on business_profiles.id = product_variants.business_id
  left join public.categories on categories.id = products.category_id
  where public.inventory_business_id() is not null
    and product_variants.barcode_value = btrim(p_barcode)
    and public.is_gtin(btrim(p_barcode))
    and product_variants.business_id <> public.inventory_business_id()
    and product_variants.is_active
    and products.is_active
    and business_profiles.approval_status = 'approved'
  order by
    case lower(btrim(business_profiles.business_type))
      when 'manufacturer' then 1 when 'wholesaler' then 2 when 'distributor' then 2 else 3
    end,
    (products.image_path is null),
    products.created_at,
    products.id
  limit 1;
$$;

revoke execute on function public.clean_bulk_tiers(jsonb) from public, anon, authenticated;
revoke execute on function public.bulk_price(numeric, jsonb, numeric)
  from public, anon, authenticated;
revoke execute on function public.set_bulk_tiers(uuid, jsonb) from public, anon;
revoke execute on function public.lookup_global_barcode(text) from public, anon;
grant execute on function public.set_bulk_tiers(uuid, jsonb) to authenticated;
grant execute on function public.lookup_global_barcode(text) to authenticated;

notify pgrst, 'reload schema';
commit;
