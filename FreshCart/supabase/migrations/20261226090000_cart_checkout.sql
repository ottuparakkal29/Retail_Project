-- The new cart: saved addresses, delivery slots, rider tip, coupons, handling fee and the 4-digit
-- delivery code. Needs 20261226070000_online_orders.sql. Safe to run more than once.
alter table public.orders
  add column if not exists handling_fee numeric(12, 2) not null default 0 check (handling_fee >= 0),
  add column if not exists tip_amount numeric(12, 2) not null default 0 check (tip_amount >= 0),
  add column if not exists discount_amount numeric(12, 2) not null default 0
    check (discount_amount >= 0),
  add column if not exists coupon_code text,
  add column if not exists delivery_slot text;

-- A coupon works once per customer. Set is_active to false to stop one.
create table if not exists public.coupons (
  code text primary key check (code = upper(btrim(code)) and code <> ''),
  label text not null,
  discount numeric(12, 2) not null default 0 check (discount >= 0),
  free_delivery boolean not null default false,
  min_subtotal numeric(12, 2) not null default 0 check (min_subtotal >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.coupons enable row level security;
revoke all on public.coupons from anon, authenticated;
grant select on public.coupons to anon, authenticated;
drop policy if exists "Anyone can read active coupons" on public.coupons;
create policy "Anyone can read active coupons" on public.coupons
  for select to anon, authenticated using (is_active);
insert into public.coupons (code, label, discount, free_delivery, min_subtotal)
values
  ('FRESH20', '₹20 off above ₹199', 20, false, 199),
  ('B5FREE', 'Free delivery', 0, true, 0)
on conflict (code) do nothing;

create table if not exists public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles (id) on delete cascade,
  label text not null check (length(label) between 1 and 30),
  recipient text not null check (length(recipient) between 1 and 100),
  phone text not null check (phone ~ '^[0-9]{10}$'),
  line text not null check (length(line) between 5 and 300),
  landmark text not null default '' check (length(landmark) <= 100),
  pincode text not null check (pincode ~ '^[1-9][0-9]{5}$'),
  created_at timestamptz not null default now()
);
create index if not exists customer_addresses_customer_id_idx
  on public.customer_addresses (customer_id);
alter table public.customer_addresses enable row level security;
revoke all on public.customer_addresses from anon, authenticated;
grant select, insert, delete on public.customer_addresses to authenticated;
drop policy if exists "Customers manage their own addresses" on public.customer_addresses;
create policy "Customers manage their own addresses" on public.customer_addresses
  for all to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = customer_addresses.customer_id
        and profiles.auth_user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.profiles
      where profiles.id = customer_addresses.customer_id
        and profiles.auth_user_id = (select auth.uid())
    )
  );

-- Charged on each shop's order. The cart shows the same number.
create or replace function public.order_handling_fee()
returns numeric
language sql
immutable
set search_path = ''
as $$
  select 5::numeric;
$$;

-- As before, but the total an order is checked against includes the new charges.
create or replace function public.enforce_order_update_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_is_customer boolean := false;
  v_is_business boolean := false;
  v_item_count integer;
  v_item_total numeric;
begin
  new.updated_at := now();

  if v_user_id is null then
    return new;
  end if;

  if new.status is not distinct from old.status
    and new.payment_status is not distinct from old.payment_status
    and new.rejection_reason is not distinct from old.rejection_reason then
    return new;
  end if;

  -- Set only by the functions that have checked the 4-digit delivery code.
  if current_setting('app.delivery_otp_verified', true) = old.id::text then
    return new;
  end if;

  select exists (
    select 1
    from public.profiles
    where profiles.id = old.customer_id
      and profiles.auth_user_id = v_user_id
  ) into v_is_customer;

  select exists (
    select 1
    from public.profiles
    join public.business_profiles on business_profiles.user_id = profiles.id
    where profiles.auth_user_id = v_user_id
      and profiles.role = 'business'
      and business_profiles.approval_status = 'approved'
      and business_profiles.id = old.business_id
  ) into v_is_business;

  if v_is_business then
    if not (
      (old.status = 'pending' and new.status in ('accepted', 'rejected'))
      or (old.status = 'accepted' and new.status = 'preparing')
      or (
        old.status = 'preparing'
        and new.status = case old.fulfillment_type
          when 'pickup' then 'ready_for_pickup'
          else 'out_for_delivery'
        end
      )
      or (old.status in ('ready_for_pickup', 'out_for_delivery') and new.status = 'delivered')
    ) then
      raise exception 'An order cannot move from % to %', old.status, new.status
        using detail = 'ORDER_INVALID_TRANSITION';
    end if;

    if new.status = 'rejected' then
      if nullif(btrim(new.rejection_reason), '') is null then
        raise exception 'A reason is required to reject an order'
          using detail = 'ORDER_REJECTION_REASON_REQUIRED';
      end if;
      new.rejection_reason := btrim(new.rejection_reason);
      new.payment_status := old.payment_status;
    elsif new.status = 'delivered' then
      new.payment_status := 'paid';
      new.rejection_reason := old.rejection_reason;
    else
      new.payment_status := old.payment_status;
      new.rejection_reason := old.rejection_reason;
    end if;

    if new.status = 'accepted' then
      select count(*), coalesce(sum(order_items.total_price), 0)
      into v_item_count, v_item_total
      from public.order_items
      where order_items.order_id = old.id;

      if v_item_count = 0 then
        raise exception 'This order has no items yet' using detail = 'ORDER_HAS_NO_ITEMS';
      end if;
      if v_item_total <> old.subtotal or old.subtotal - old.discount_amount + old.delivery_charge
        + old.handling_fee + old.tip_amount <> old.total_amount then
        raise exception 'The order total does not match its items'
          using detail = 'ORDER_TOTAL_MISMATCH';
      end if;
    end if;
  elsif v_is_customer then
    if not (old.status = 'pending' and new.status = 'cancelled') then
      raise exception 'Only a pending order can be cancelled'
        using detail = 'ORDER_NOT_CANCELLABLE';
    end if;
    new.payment_status := old.payment_status;
    new.rejection_reason := old.rejection_reason;
  else
    raise exception 'You are not allowed to change this order' using errcode = '42501';
  end if;

  return new;
end;
$$;

-- As before, plus the slot, tip, coupon and handling fee.
drop function if exists public.place_order(jsonb, text, text, text, text, text, numeric, uuid);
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
      products.name, wanted.quantity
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
    order by product_variants.id
    for update of product_variants
  loop
    v_found := v_found + 1;
    if v_line.quantity is null or v_line.quantity <= 0 then
      raise exception 'Quantities must be greater than zero' using detail = 'INVALID_QUANTITY';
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
      unit_price, quantity, total_price
    )
    select
      v_order_id, products.id, product_variants.id, products.name, product_variants.label,
      product_variants.price_rupees, wanted.quantity,
      round(product_variants.price_rupees * wanted.quantity, 2)
    from (
      select (item ->> 'variant_id')::uuid as variant_id, sum((item ->> 'quantity')::integer) as quantity
      from jsonb_array_elements(p_items) as item
      group by 1
    ) as wanted
    join public.product_variants on product_variants.id = wanted.variant_id
    join public.products on products.id = product_variants.product_id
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

-- As before, but a home delivery is finished with confirm_delivery.
create or replace function public.set_order_status(p_order_id uuid, p_status text, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = '42501', detail = 'NOT_SIGNED_IN';
  end if;
  if p_status = 'delivered' and exists (
    select 1 from public.orders
    where orders.id = p_order_id
      and orders.fulfillment_type = 'delivery'
      and orders.business_id = public.inventory_business_id()
  ) then
    raise exception 'Enter the customer''s 4-digit delivery code'
      using detail = 'DELIVERY_CODE_REQUIRED';
  end if;
  update public.orders
  set status = p_status,
      rejection_reason = case when p_status = 'rejected' then left(btrim(p_reason), 300)
        else orders.rejection_reason end
  where orders.id = p_order_id
    and (
      exists (
        select 1 from public.profiles
        where profiles.id = orders.customer_id and profiles.auth_user_id = auth.uid()
      )
      or orders.business_id = public.inventory_business_id()
    );
  if not found then
    raise exception 'This order was not found' using detail = 'NOT_FOUND';
  end if;
end;
$$;

-- The shop finishes a home delivery with the 4-digit code the customer reads out.
create or replace function public.confirm_delivery(p_order_id uuid, p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
begin
  select orders.status, orders.fulfillment_type, orders.delivery_otp into v_order
  from public.orders
  where orders.id = p_order_id
    and orders.business_id = public.inventory_business_id()
  for update;
  if not found then
    raise exception 'This order was not found' using detail = 'NOT_FOUND';
  end if;
  if v_order.status <> 'out_for_delivery' then
    raise exception 'This order is not out for delivery' using detail = 'ORDER_INVALID_TRANSITION';
  end if;
  if btrim(p_code) is distinct from v_order.delivery_otp then
    raise exception 'That code is not right. Ask the customer to read it again.'
      using detail = 'WRONG_DELIVERY_CODE';
  end if;

  perform set_config('app.delivery_otp_verified', p_order_id::text, true);
  update public.orders
  set status = 'delivered', payment_status = 'paid', otp_verified_at = now()
  where orders.id = p_order_id;
  perform set_config('app.delivery_otp_verified', '', true);
end;
$$;

revoke execute on function public.order_handling_fee() from public, anon, authenticated;
revoke execute on function public.enforce_order_update_rules() from public, anon, authenticated;
revoke execute on function public.place_order(jsonb, text, text, text, text, text, numeric, uuid, text, numeric, text) from public, anon;
revoke execute on function public.set_order_status(uuid, text, text) from public, anon;
revoke execute on function public.confirm_delivery(uuid, text) from public, anon;
grant execute on function public.place_order(jsonb, text, text, text, text, text, numeric, uuid, text, numeric, text) to authenticated;
grant execute on function public.set_order_status(uuid, text, text) to authenticated;
grant execute on function public.confirm_delivery(uuid, text) to authenticated;

notify pgrst, 'reload schema';
