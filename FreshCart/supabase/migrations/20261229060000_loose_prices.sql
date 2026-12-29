-- Loose goods are bought without a selling price; it is set in Repacking.
-- Needs 20261229030000_expiry_dates.sql. Safe to run more than once. Changes no table.
begin;

-- 1. Packing also saves the selling price of the packs, together with the stock or not at all.
-- An item in p_items may have a price, as the shop types it in set_variant_price.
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
  if exists (
    select 1 from jsonb_array_elements(p_items) as item
    where coalesce(round((item ->> 'price')::numeric, 2), 1) not between 0.01 and 999999
  ) then
    raise exception 'The price must be between 0.01 and 999999' using detail = 'INVALID_PRICE';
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
      (item ->> 'kg')::numeric as kg,
      (
        select (sent ->> 'price')::numeric from jsonb_array_elements(p_items) as sent
        where sent ->> 'variant_id' = item ->> 'variant_id'
      ) as price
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
    -- The selling price typed next to the packs. Without one it stays as it was.
    if v_line.price is not null then
      perform public.set_variant_price(v_line.variant_id, v_line.price);
    end if;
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

-- 2. Something without a selling price (0) is not sold: not in the online shop, not in an order and
-- not on a bill.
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
            and product_variants.price_rupees > 0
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

create or replace function public.change_bill_item(p_variant_id uuid, p_delta integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.lock_own_bill();
  v_stock numeric;
  v_price numeric;
  v_quantity integer;
begin
  select product_variants.stock_quantity, product_variants.price_rupees into v_stock, v_price
  from public.product_variants
  where product_variants.id = p_variant_id
    and product_variants.business_id = v_business_id
    and product_variants.is_active;
  if not found then
    raise exception 'This item is no longer in your shop' using detail = 'NOT_FOUND';
  end if;
  if p_delta > 0 and v_price = 0 then
    raise exception 'This item has no selling price yet. Set it in Repacking.'
      using detail = 'NO_PRICE';
  end if;

  select coalesce(max(bill_items.quantity), 0) + p_delta into v_quantity
  from public.bill_items
  where bill_items.business_id = v_business_id
    and bill_items.variant_id = p_variant_id;
  if p_delta > 0 and v_quantity > v_stock then
    raise exception 'There are only % in stock', trim_scale(v_stock)
      using detail = 'INSUFFICIENT_STOCK';
  end if;

  insert into public.bill_items as existing (business_id, variant_id, quantity)
  values (v_business_id, p_variant_id, greatest(v_quantity, 0))
  on conflict (business_id, variant_id) do update
  set quantity = excluded.quantity,
      -- An item that comes back goes to the end of the bill.
      added_at = case when existing.quantity = 0 then excluded.added_at else existing.added_at end;
end;
$$;

notify pgrst, 'reload schema';
commit;
