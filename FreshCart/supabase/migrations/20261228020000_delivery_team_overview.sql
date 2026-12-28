-- The shop's Delivery Team page: vehicles, who is online, today's numbers, and the live map.

alter table public.delivery_staff
  add column if not exists vehicle_type text,
  add column if not exists vehicle_number text,
  add column if not exists is_online boolean not null default true;
alter table public.delivery_staff drop constraint if exists delivery_staff_vehicle_check;
alter table public.delivery_staff add constraint delivery_staff_vehicle_check check (
  (vehicle_type is null or vehicle_type in (
    'Electric Scooter', 'Scooter', 'Motorcycle', 'Bicycle', 'Auto Rickshaw', 'Car', 'On Foot'
  ))
  and (vehicle_number is null or length(vehicle_number) between 1 and 15)
);

/*
 * The shop's delivery people, its place on the map, and its home deliveries: the packed ones, the
 * ones on the road and the ones delivered today. A person's place is only there while they carry
 * an order.
 */
create or replace function public.get_delivery_team()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with shop as (
    select id, shop_lat, shop_lng,
      date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata' as today
    from public.business_profiles
    where id = public.inventory_business_id()
  ),
  deliveries as (
    select orders.*,
      (orders.status_times ->> 'delivered')::timestamptz as delivered_at,
      coalesce((
        select sum(order_items.quantity) from public.order_items
        where order_items.order_id = orders.id
      ), 0) as products
    from public.orders
    join shop on shop.id = orders.business_id
    where orders.fulfillment_type = 'delivery'
      and (
        orders.status in ('preparing', 'out_for_delivery')
        or orders.created_at >= shop.today
        or (
          orders.status = 'delivered'
          and (orders.status_times ->> 'delivered')::timestamptz >= shop.today
        )
      )
  )
  select jsonb_build_object(
    'now', now(),
    'shop_lat', shop.shop_lat,
    'shop_lng', shop.shop_lng,
    -- Orders placed today. Refused and cancelled ones do not count.
    'today', (
      select jsonb_build_object(
        'orders', count(*),
        'products', coalesce(sum(products), 0),
        'delivered', count(*) filter (where status = 'delivered'),
        'delivered_products', coalesce(sum(products) filter (where status = 'delivered'), 0)
      )
      from deliveries
      where created_at >= shop.today and status not in ('rejected', 'cancelled')
    ),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', staff.id,
        'name', staff.full_name,
        'phone', staff.phone,
        'vehicle_type', staff.vehicle_type,
        'vehicle_number', staff.vehicle_number,
        'online', staff.is_online,
        'joined', staff.user_id is not null,
        'code', staff.pairing_code,
        'lat', place.lat,
        'lng', place.lng,
        'seen_at', place.updated_at,
        'open_orders', (
          select count(*) from deliveries
          where delivery_staff_id = staff.id and status = 'out_for_delivery'
        ),
        'done_today', done.orders,
        'done_products', done.products,
        'earned_today', done.earned
      ) order by staff.created_at, staff.id)
      from public.delivery_staff as staff
      left join public.delivery_locations as place on place.staff_id = staff.id
      cross join lateral (
        select count(*) as orders, coalesce(sum(products), 0) as products,
          coalesce(sum(delivery_charge + tip_amount), 0) as earned
        from deliveries
        where delivery_staff_id = staff.id and status = 'delivered' and delivered_at >= shop.today
      ) as done
      where staff.business_id = shop.id and staff.is_active
    ), '[]'::jsonb),
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id,
        'order_number', order_number,
        'status', status,
        'staff_id', delivery_staff_id,
        'picked_up_at', picked_up_at,
        'customer_name', customer_name,
        'address', delivery_address,
        'lat', delivery_lat,
        'lng', delivery_lng,
        'products', products,
        'total', total_amount,
        'payment_method', payment_method
      ) order by status = 'delivered', created_at desc, id)
      from deliveries
      where status in ('preparing', 'out_for_delivery')
        or (status = 'delivered' and delivered_at >= shop.today)
    ), '[]'::jsonb)
  )
  from shop;
$$;

/* Checks what the shop typed about a person, and gives it back tidy. */
create or replace function public.check_delivery_person(
  p_name text, p_phone text, p_vehicle_type text, p_vehicle_number text,
  out name text, out vehicle_type text, out vehicle_number text
)
language plpgsql
immutable
set search_path = ''
as $$
begin
  name := btrim(p_name);
  vehicle_type := nullif(btrim(p_vehicle_type), '');
  vehicle_number := nullif(upper(btrim(p_vehicle_number)), '');
  if name is null or length(name) not between 1 and 60 then
    raise exception 'Enter the name' using detail = 'INVALID_NAME';
  end if;
  if p_phone is null or p_phone !~ '^[0-9]{10}$' then
    raise exception 'Enter a 10-digit phone number' using detail = 'INVALID_PHONE';
  end if;
  if vehicle_number is not null and vehicle_number !~ '^[A-Z0-9 -]{1,15}$' then
    raise exception 'Check the vehicle number' using detail = 'INVALID_VEHICLE';
  end if;
end;
$$;
revoke execute on function public.check_delivery_person(text, text, text, text)
  from public, anon, authenticated;

/* The vehicle can be left out. Gives back the new code. */
drop function if exists public.add_delivery_person(text, text);
create or replace function public.add_delivery_person(
  p_name text, p_phone text,
  p_vehicle_type text default null, p_vehicle_number text default null,
  p_online boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.require_business_id();
  v_checked record;
  v_staff record;
begin
  v_checked := public.check_delivery_person(p_name, p_phone, p_vehicle_type, p_vehicle_number);
  if exists (
    select 1 from public.delivery_staff
    where business_id = v_business_id and phone = p_phone and is_active
  ) then
    raise exception 'This phone number is already in your team' using detail = 'ALREADY_ADDED';
  end if;
  insert into public.delivery_staff as staff (
    business_id, full_name, phone, is_active, pairing_code, vehicle_type, vehicle_number, is_online
  )
  values (
    v_business_id, v_checked.name, p_phone, true, public.new_delivery_code(),
    v_checked.vehicle_type, v_checked.vehicle_number, coalesce(p_online, true)
  )
  -- Someone who was removed before and comes back.
  on conflict (business_id, phone) do update
  set full_name = excluded.full_name,
      is_active = true,
      user_id = null,
      email = null,
      paired_at = null,
      pairing_code = excluded.pairing_code,
      vehicle_type = excluded.vehicle_type,
      vehicle_number = excluded.vehicle_number,
      is_online = excluded.is_online
  returning staff.id, staff.pairing_code into v_staff;
  return jsonb_build_object('id', v_staff.id, 'code', v_staff.pairing_code);
end;
$$;

create or replace function public.update_delivery_person(
  p_staff_id uuid, p_name text, p_phone text, p_vehicle_type text, p_vehicle_number text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.require_business_id();
  v_checked record;
begin
  v_checked := public.check_delivery_person(p_name, p_phone, p_vehicle_type, p_vehicle_number);
  update public.delivery_staff
  set full_name = v_checked.name, phone = p_phone,
      vehicle_type = v_checked.vehicle_type, vehicle_number = v_checked.vehicle_number
  where id = p_staff_id and business_id = v_business_id and is_active;
  if not found then
    raise exception 'This person is not in your team' using detail = 'NOT_FOUND';
  end if;
exception
  when unique_violation then
    raise exception 'This phone number was already used for someone in your team'
      using detail = 'ALREADY_ADDED';
end;
$$;

/* For the shop and for the person. Someone offline gets no new orders, and keeps the ones they have. */
create or replace function public.set_delivery_online(p_staff_id uuid, p_online boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.delivery_staff set is_online = coalesce(p_online, true)
  where id = p_staff_id and is_active
    and (public.owns_delivery_staff(id) or business_id = public.inventory_business_id());
  if not found then
    raise exception 'This person is not in your team' using detail = 'NOT_FOUND';
  end if;
end;
$$;

/* As before, but not to someone who is offline. */
create or replace function public.assign_delivery(p_order_id uuid, p_staff_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.require_business_id();
  v_order record;
begin
  if p_staff_id is not null then
    perform 1 from public.delivery_staff
    where id = p_staff_id and business_id = v_business_id and is_active and user_id is not null
    for update;
    if not found then
      raise exception 'This person has not joined your team yet' using detail = 'NOT_JOINED';
    end if;
    if not exists (
      select 1 from public.delivery_staff where id = p_staff_id and is_online
    ) and not exists (
      select 1 from public.orders
      where id = p_order_id and delivery_staff_id = p_staff_id and status = 'out_for_delivery'
    ) then
      raise exception 'This person is offline today' using detail = 'OFFLINE';
    end if;
  end if;
  select status, fulfillment_type, delivery_staff_id into v_order
  from public.orders
  where id = p_order_id and business_id = v_business_id
  for update;
  if not found then
    raise exception 'This order was not found' using detail = 'NOT_FOUND';
  end if;
  if v_order.fulfillment_type <> 'delivery'
    or v_order.status not in ('preparing', 'out_for_delivery') then
    raise exception 'This order cannot be sent for delivery now'
      using detail = 'ORDER_INVALID_TRANSITION';
  end if;
  if v_order.status = 'out_for_delivery'
    and v_order.delivery_staff_id is not distinct from p_staff_id then
    return;
  end if;
  update public.orders
  set status = 'out_for_delivery', delivery_staff_id = p_staff_id, picked_up_at = null,
      wrong_code_count = 0
  where id = p_order_id;
end;
$$;

/* As before, plus whether the person is online. */
create or replace function public.get_delivery_dashboard()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select staff.id, staff.full_name, shop.business_name, shop.address, shop.contact_phone,
      shop.shop_lat, shop.shop_lng, staff.paired_at, staff.is_online
    from public.delivery_staff as staff
    join public.business_profiles as shop on shop.id = staff.business_id
    where staff.user_id = auth.uid() and staff.is_active
  )
  select jsonb_build_object(
    'shops', coalesce((
      select jsonb_agg(jsonb_build_object(
        'staff_id', mine.id,
        'name', mine.full_name,
        'online', mine.is_online,
        'shop_name', mine.business_name,
        'shop_address', mine.address,
        'shop_phone', mine.contact_phone,
        'shop_lat', mine.shop_lat,
        'shop_lng', mine.shop_lng
      ) order by mine.paired_at, mine.id)
      from mine
    ), '[]'::jsonb),
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', orders.id,
        'staff_id', orders.delivery_staff_id,
        'order_number', orders.order_number,
        'status', orders.status,
        'sent_at', orders.status_times ->> 'out_for_delivery',
        'picked_up_at', orders.picked_up_at,
        'delivered_at', orders.status_times ->> 'delivered',
        'customer_name', orders.customer_name,
        -- Needed only until the order is handed over.
        'customer_phone', case when orders.status = 'out_for_delivery' then orders.customer_phone end,
        'address', orders.delivery_address,
        'notes', orders.customer_notes,
        'lat', orders.delivery_lat,
        'lng', orders.delivery_lng,
        'total', orders.total_amount,
        'payment_method', orders.payment_method,
        'payment_status', orders.payment_status,
        'payout', orders.delivery_charge + orders.tip_amount,
        'items', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', order_items.id,
            'name', order_items.product_name,
            'label', order_items.variant_label,
            'quantity', order_items.quantity,
            'total', order_items.total_price
          ) order by order_items.product_name, order_items.id), '[]'::jsonb)
          from public.order_items where order_items.order_id = orders.id
        )
      ) order by orders.status = 'delivered', orders.created_at, orders.id)
      from public.orders
      join mine on mine.id = orders.delivery_staff_id
      where orders.status = 'out_for_delivery'
        or (
          orders.status = 'delivered'
          and (orders.status_times ->> 'delivered')::timestamptz
            >= date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'
        )
    ), '[]'::jsonb)
  );
$$;

do $$
declare
  v_function text;
begin
  foreach v_function in array array[
    'add_delivery_person(text, text, text, text, boolean)',
    'update_delivery_person(uuid, text, text, text, text)',
    'set_delivery_online(uuid, boolean)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', v_function);
    execute format('grant execute on function public.%s to authenticated', v_function);
  end loop;
end;
$$;

notify pgrst, 'reload schema';
