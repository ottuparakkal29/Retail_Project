-- Online ordering from the storefront, cash on delivery. Needs 20261226060000 and the existing
-- orders tables. Safe to run more than once.
alter table public.orders add column if not exists customer_name text;
alter table public.order_items
  add column if not exists variant_id uuid references public.product_variants (id) on delete set null,
  add column if not exists variant_label text;

-- Orders are now created and changed only through the functions below. Before this, any signed-in
-- user could write an order directly, for example one already marked as paid.
revoke insert, update on public.orders from authenticated;
revoke insert, update on public.order_items from authenticated;

-- The delivery charge shown on the storefront: 25 for a delivery under 299, otherwise free.
create or replace function public.order_delivery_charge(p_subtotal numeric, p_fulfillment text)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case when p_fulfillment = 'delivery' and p_subtotal < 299 then 25 else 0 end::numeric;
$$;

-- Change stock for an order and record it. Internal: the caller has already checked access.
create or replace function public.change_order_stock(
  p_variant_id uuid,
  p_delta numeric,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_variant public.product_variants;
begin
  update public.product_variants
  set stock_quantity = product_variants.stock_quantity + p_delta, updated_at = now()
  where product_variants.id = p_variant_id
  returning * into v_variant;
  if not found then
    return;
  end if;
  insert into public.inventory_transactions (
    business_id, variant_id, product_name, variant_label,
    change_amount, reason, previous_stock, new_stock
  )
  select
    v_variant.business_id, v_variant.id, products.name, v_variant.label,
    p_delta, p_reason, v_variant.stock_quantity - p_delta, v_variant.stock_quantity
  from public.products
  where products.id = v_variant.product_id;
end;
$$;

-- The old rule compared an item with the product's lowest price, which is wrong for bigger packs.
-- place_order checks each pack itself.
create or replace function public.enforce_order_item_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null
    and current_setting('app.placing_order', true) is distinct from 'on' then
    raise exception 'Order items can only be added by placing an order' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Place an order: one per shop in the cart. Everything is checked and taken out of stock
-- together, or nothing is ordered. p_request_id makes a retry return the same orders instead of
-- ordering twice. p_expected_total is the total the customer saw.
create or replace function public.place_order(
  p_items jsonb,
  p_fulfillment text,
  p_name text,
  p_phone text,
  p_address text,
  p_notes text,
  p_expected_total numeric,
  p_request_id uuid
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
    order by 1
  loop
    insert into public.orders (
      customer_id, business_id, status, fulfillment_type, payment_method, payment_status,
      subtotal, delivery_charge, total_amount,
      customer_name, customer_phone, delivery_address, customer_notes, idempotency_key
    )
    values (
      v_customer_id, v_shop.business_id, 'pending', p_fulfillment, 'cod', 'unpaid',
      v_shop.subtotal,
      public.order_delivery_charge(v_shop.subtotal, p_fulfillment),
      v_shop.subtotal + public.order_delivery_charge(v_shop.subtotal, p_fulfillment),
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
    v_total := v_total + v_shop.subtotal
      + public.order_delivery_charge(v_shop.subtotal, p_fulfillment);
  end loop;
  perform set_config('app.placing_order', '', true);

  if v_total is distinct from p_expected_total then
    raise exception 'A price changed. Check your cart and try again.' using detail = 'PRICE_CHANGED';
  end if;

  perform public.change_order_stock(order_items.variant_id, -order_items.quantity, 'SALE')
  from public.order_items
  where order_items.order_id = any (v_order_ids);

  return v_order_ids;
end;
$$;

-- Move an order on. The shop follows accepted, preparing, ready or out for delivery, delivered,
-- or rejects it with a reason; the customer can cancel while it is pending. The existing trigger
-- enforce_order_update_rules checks who is asking and which step comes next.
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

-- Put the items back in stock when an order is rejected or cancelled.
create or replace function public.restore_order_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.change_order_stock(items.variant_id, items.quantity, 'RETURN')
  from (
    select order_items.variant_id, order_items.quantity
    from public.order_items
    where order_items.order_id = new.id and order_items.variant_id is not null
    order by order_items.variant_id
  ) as items;
  return null;
end;
$$;

drop trigger if exists orders_restore_stock on public.orders;
create trigger orders_restore_stock
  after update of status on public.orders
  for each row
  when (
    new.status in ('rejected', 'cancelled') and old.status not in ('rejected', 'cancelled')
  )
  execute function public.restore_order_stock();

revoke execute on function public.order_delivery_charge(numeric, text) from public, anon, authenticated;
revoke execute on function public.change_order_stock(uuid, numeric, text) from public, anon, authenticated;
revoke execute on function public.restore_order_stock() from public, anon, authenticated;
revoke execute on function public.enforce_order_item_rules() from public, anon, authenticated;
revoke execute on function public.place_order(jsonb, text, text, text, text, text, numeric, uuid) from public, anon;
revoke execute on function public.set_order_status(uuid, text, text) from public, anon;
grant execute on function public.place_order(jsonb, text, text, text, text, text, numeric, uuid) to authenticated;
grant execute on function public.set_order_status(uuid, text, text) to authenticated;

notify pgrst, 'reload schema';
