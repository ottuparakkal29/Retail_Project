-- Delivery people: the shop adds them, gives them orders, and the customer follows the order on a map.
--
-- Also closes gaps in the old delivery rules. A delivery person no longer reads orders directly
-- (that showed them the customer's secret code), nobody can claim a staff record with only a phone
-- number or an unconfirmed email, and a join code works once.

-- 1. New columns -----------------------------------------------------------------------------

alter table public.customer_addresses
  add column if not exists lat double precision,
  add column if not exists lng double precision;
alter table public.customer_addresses drop constraint if exists customer_addresses_pin_check;
alter table public.customer_addresses add constraint customer_addresses_pin_check check (
  (lat is null and lng is null)
  or (lat is not null and lng is not null and lat between -90 and 90 and lng between -180 and 180)
);

-- A pin can be added to an address that is already saved.
grant update (lat, lng) on public.customer_addresses to authenticated;

alter table public.business_profiles
  add column if not exists shop_lat double precision,
  add column if not exists shop_lng double precision;

alter table public.orders
  add column if not exists delivery_lat double precision,
  add column if not exists delivery_lng double precision,
  add column if not exists picked_up_at timestamptz,
  add column if not exists wrong_code_count integer not null default 0;

create index if not exists orders_delivery_staff_id_idx
  on public.orders (delivery_staff_id) where delivery_staff_id is not null;

-- Only the latest place of each delivery person, and only while they carry an order.
-- Nobody reads or writes it directly; the functions below decide who sees what.
create table if not exists public.delivery_locations (
  staff_id uuid primary key references public.delivery_staff (id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  accuracy double precision,
  updated_at timestamptz not null default now()
);
alter table public.delivery_locations enable row level security;
revoke all on public.delivery_locations from anon, authenticated;

-- Wrong join codes, so that codes cannot be guessed.
create table if not exists public.delivery_join_failures (
  user_id uuid not null,
  failed_at timestamptz not null default now()
);
create index if not exists delivery_join_failures_user_idx
  on public.delivery_join_failures (user_id, failed_at);
alter table public.delivery_join_failures enable row level security;
revoke all on public.delivery_join_failures from anon, authenticated;

-- 2. Close the old gaps ----------------------------------------------------------------------

drop policy if exists "Delivery partners can read assigned orders" on public.orders;
drop policy if exists "Delivery staff can view assigned orders" on public.orders;
drop policy if exists "Delivery staff can complete assigned orders" on public.orders;
drop policy if exists "Delivery staff can view assigned order items" on public.order_items;
drop policy if exists "Delivery partners can read their staff row" on public.delivery_staff;
revoke insert, update, delete on public.delivery_staff from anon, authenticated;

drop function if exists public.claim_delivery_staff_profile(text);
drop function if exists public.regenerate_delivery_pairing_code(uuid);

-- Its trigger is on the sign-in system's own table, so it stays but does nothing.
create or replace function public.auto_link_delivery_staff()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  return new;
end;
$$;
revoke execute on function public.auto_link_delivery_staff() from public, anon, authenticated;

-- Codes that were already used stop working. The people stay joined.
update public.delivery_staff set pairing_code = null
where user_id is not null and pairing_code is not null;

-- 3. For the shop ----------------------------------------------------------------------------

create or replace function public.new_delivery_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_code text;
begin
  loop
    v_code := (
      100000 + ('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint
        % 900000
    )::text;
    exit when not exists (select 1 from public.delivery_staff where pairing_code = v_code);
  end loop;
  return v_code;
end;
$$;
revoke execute on function public.new_delivery_code() from public, anon, authenticated;

create or replace function public.require_business_id()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.inventory_business_id();
begin
  if v_business_id is null then
    raise exception 'Sign in with your shop account' using errcode = '42501', detail = 'NOT_A_BUSINESS';
  end if;
  return v_business_id;
end;
$$;
revoke execute on function public.require_business_id() from public, anon, authenticated;

/* The shop's delivery people and its place on the map. */
create or replace function public.get_delivery_team()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'shop_lat', shop.shop_lat,
    'shop_lng', shop.shop_lng,
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', staff.id,
        'name', staff.full_name,
        'phone', staff.phone,
        'joined', staff.user_id is not null,
        'code', staff.pairing_code,
        'open_orders', (
          select count(*) from public.orders
          where orders.delivery_staff_id = staff.id and orders.status = 'out_for_delivery'
        )
      ) order by staff.created_at, staff.id)
      from public.delivery_staff as staff
      where staff.business_id = shop.id and staff.is_active
    ), '[]'::jsonb)
  )
  from public.business_profiles as shop
  where shop.id = public.inventory_business_id();
$$;

create or replace function public.add_delivery_person(p_name text, p_phone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.require_business_id();
  v_name text := btrim(p_name);
begin
  if v_name is null or length(v_name) not between 1 and 60 then
    raise exception 'Enter the name' using detail = 'INVALID_NAME';
  end if;
  if p_phone is null or p_phone !~ '^[0-9]{10}$' then
    raise exception 'Enter a 10-digit phone number' using detail = 'INVALID_PHONE';
  end if;
  if exists (
    select 1 from public.delivery_staff
    where business_id = v_business_id and phone = p_phone and is_active
  ) then
    raise exception 'This phone number is already in your team' using detail = 'ALREADY_ADDED';
  end if;
  insert into public.delivery_staff (business_id, full_name, phone, is_active, pairing_code)
  values (v_business_id, v_name, p_phone, true, public.new_delivery_code())
  -- Someone who was removed before and comes back.
  on conflict (business_id, phone) do update
  set full_name = excluded.full_name,
      is_active = true,
      user_id = null,
      email = null,
      paired_at = null,
      pairing_code = excluded.pairing_code;
end;
$$;

/* For a new phone or account. The old one loses access at once. */
create or replace function public.reset_delivery_code(p_staff_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.delivery_staff
  set pairing_code = public.new_delivery_code(), user_id = null, paired_at = null
  where id = p_staff_id and business_id = public.require_business_id() and is_active;
  if not found then
    raise exception 'This person is not in your team' using detail = 'NOT_FOUND';
  end if;
  delete from public.delivery_locations where staff_id = p_staff_id;
end;
$$;

create or replace function public.remove_delivery_person(p_staff_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Waits for an order being given to this person right now.
  perform 1 from public.delivery_staff
  where id = p_staff_id and business_id = public.require_business_id() and is_active
  for update;
  if not found then
    raise exception 'This person is not in your team' using detail = 'NOT_FOUND';
  end if;
  if exists (
    select 1 from public.orders
    where delivery_staff_id = p_staff_id and status = 'out_for_delivery'
  ) then
    raise exception 'They still have an order to deliver. Give it to someone else first.'
      using detail = 'HAS_OPEN_ORDERS';
  end if;
  update public.delivery_staff
  set is_active = false, user_id = null, pairing_code = null, paired_at = null
  where id = p_staff_id;
  delete from public.delivery_locations where staff_id = p_staff_id;
end;
$$;

create or replace function public.set_shop_pin(p_lat double precision, p_lng double precision)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_lat is null or p_lng is null
    or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Choose the place on the map' using detail = 'INVALID_PIN';
  end if;
  update public.business_profiles set shop_lat = p_lat, shop_lng = p_lng
  where id = public.require_business_id();
end;
$$;

/*
 * Sends a packed order out with a delivery person, or gives an order that is already out to
 * someone else. Without a person the shop delivers it itself.
 */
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

-- 4. For the delivery person -----------------------------------------------------------------

/* One of the signed-in person's own places in a team, or null. */
create or replace function public.owns_delivery_staff(p_staff_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.delivery_staff
    where id = p_staff_id and user_id = auth.uid() and is_active
  );
$$;
revoke execute on function public.owns_delivery_staff(uuid) from public, anon, authenticated;

create or replace function public.join_delivery_team_with_code(p_pairing_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_staff record;
begin
  if v_user_id is null then
    return jsonb_build_object('success', false, 'message', 'Sign in first.');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('join:' || v_user_id::text, 0));
  delete from public.delivery_join_failures where failed_at < now() - interval '1 day';
  if (
    select count(*) from public.delivery_join_failures
    where user_id = v_user_id and failed_at > now() - interval '15 minutes'
  ) >= 5 then
    return jsonb_build_object(
      'success', false, 'message', 'Too many wrong codes. Wait 15 minutes and try again.'
    );
  end if;
  update public.delivery_staff
  -- The code works once.
  set user_id = v_user_id, paired_at = now(), pairing_code = null
  where pairing_code = btrim(p_pairing_code) and is_active and user_id is null
  returning id into v_staff;
  if not found then
    insert into public.delivery_join_failures (user_id) values (v_user_id);
    return jsonb_build_object(
      'success', false, 'message', 'That code is not right. Check it with your shop.'
    );
  end if;
  return jsonb_build_object('success', true, 'staff_id', v_staff.id);
end;
$$;

/* Leaves a shop's team. */
create or replace function public.leave_delivery_team(p_staff_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.delivery_staff
  where id = p_staff_id and user_id = auth.uid() and is_active for update;
  if not found then
    raise exception 'You are not in this team' using detail = 'NOT_FOUND';
  end if;
  if exists (
    select 1 from public.orders
    where delivery_staff_id = p_staff_id and status = 'out_for_delivery'
  ) then
    raise exception 'Finish your orders first, or ask the shop to give them to someone else.'
      using detail = 'HAS_OPEN_ORDERS';
  end if;
  update public.delivery_staff
  set user_id = null, paired_at = null, pairing_code = public.new_delivery_code()
  where id = p_staff_id;
  delete from public.delivery_locations where staff_id = p_staff_id;
end;
$$;

/*
 * Everything the delivery page shows: the person's shops, their open orders and what they
 * delivered today. Never the customer's secret code.
 */
create or replace function public.get_delivery_dashboard()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select staff.id, staff.full_name, shop.business_name, shop.address, shop.contact_phone,
      shop.shop_lat, shop.shop_lng, staff.paired_at
    from public.delivery_staff as staff
    join public.business_profiles as shop on shop.id = staff.business_id
    where staff.user_id = auth.uid() and staff.is_active
  )
  select jsonb_build_object(
    'shops', coalesce((
      select jsonb_agg(jsonb_build_object(
        'staff_id', mine.id,
        'name', mine.full_name,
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

/* The delivery person has the parcel. From now on the customer can follow them. */
create or replace function public.start_delivery(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.orders set picked_up_at = coalesce(picked_up_at, now())
  where id = p_order_id
    and status = 'out_for_delivery'
    and public.owns_delivery_staff(delivery_staff_id);
  if not found then
    raise exception 'This order is not yours any more' using detail = 'NOT_FOUND';
  end if;
end;
$$;

/* Saves where the delivery person is. False when they carry no order, so nothing is saved. */
create or replace function public.share_delivery_location(
  p_staff_id uuid, p_lat double precision, p_lng double precision, p_accuracy double precision
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.owns_delivery_staff(p_staff_id) or not exists (
    select 1 from public.orders
    where delivery_staff_id = p_staff_id and status = 'out_for_delivery'
      and picked_up_at is not null
  ) then
    return false;
  end if;
  insert into public.delivery_locations (staff_id, lat, lng, accuracy, updated_at)
  values (p_staff_id, p_lat, p_lng, p_accuracy, now())
  on conflict (staff_id) do update
  set lat = excluded.lat, lng = excluded.lng, accuracy = excluded.accuracy, updated_at = now();
  return true;
end;
$$;

create or replace function public.stop_delivery_location(p_staff_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.delivery_locations
  where staff_id = p_staff_id and public.owns_delivery_staff(p_staff_id);
$$;

/* As before, plus a limit on guessing. */
create or replace function public.verify_delivery_otp(p_order_id uuid, p_otp text)
returns table (success boolean, message text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
begin
  select orders.status, orders.delivery_otp, orders.wrong_code_count into v_order
  from public.orders
  where orders.id = p_order_id and public.owns_delivery_staff(orders.delivery_staff_id)
  for update;
  if not found then
    return query select false, 'This order is not yours any more.';
    return;
  end if;
  if v_order.status = 'delivered' then
    return query select false, 'This order is already delivered.';
    return;
  end if;
  if v_order.status <> 'out_for_delivery' then
    return query select false, 'This order is not out for delivery yet.';
    return;
  end if;
  if v_order.wrong_code_count >= 5 then
    return query select false, 'Too many wrong codes. Ask the shop to finish this order.';
    return;
  end if;
  if v_order.delivery_otp is null or btrim(p_otp) is distinct from v_order.delivery_otp then
    update public.orders set wrong_code_count = wrong_code_count + 1 where id = p_order_id;
    return query select false, 'That code is not right. Ask the customer to read it again.';
    return;
  end if;
  perform set_config('app.delivery_otp_verified', p_order_id::text, true);
  update public.orders
  set status = 'delivered', payment_status = 'paid', otp_verified_at = now()
  where orders.id = p_order_id;
  perform set_config('app.delivery_otp_verified', '', true);
  return query select true, 'Delivered.';
end;
$$;

/* A place is forgotten as soon as the person carries nothing. */
create or replace function public.forget_delivery_location()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.delivery_locations
  where staff_id = old.delivery_staff_id
    and not exists (
      select 1 from public.orders
      where orders.delivery_staff_id = old.delivery_staff_id
        and orders.status = 'out_for_delivery' and orders.picked_up_at is not null
    );
  return null;
end;
$$;
revoke execute on function public.forget_delivery_location() from public, anon, authenticated;
drop trigger if exists orders_forget_delivery_location on public.orders;
create trigger orders_forget_delivery_location
  after update on public.orders
  for each row
  when (
    old.delivery_staff_id is not null and old.picked_up_at is not null
    and (
      new.status is distinct from old.status
      or new.delivery_staff_id is distinct from old.delivery_staff_id
      or new.picked_up_at is null
    )
  )
  execute function public.forget_delivery_location();

-- 5. For the customer ------------------------------------------------------------------------

/* place_order, plus the pin of the address on the map. */
create or replace function public.place_order_with_pin(
  p_items jsonb,
  p_fulfillment text,
  p_name text,
  p_phone text,
  p_address text,
  p_notes text,
  p_expected_total numeric,
  p_request_id uuid,
  p_slot text,
  p_tip numeric,
  p_coupon text,
  p_lat double precision,
  p_lng double precision
)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_ids uuid[];
begin
  v_order_ids := public.place_order(
    p_items, p_fulfillment, p_name, p_phone, p_address, p_notes, p_expected_total, p_request_id,
    p_slot, p_tip, p_coupon
  );
  if p_fulfillment = 'delivery' and p_lat between -90 and 90 and p_lng between -180 and 180 then
    update public.orders set delivery_lat = p_lat, delivery_lng = p_lng
    where id = any (v_order_ids) and delivery_lat is null and status = 'pending';
  end if;
  return v_order_ids;
end;
$$;

/*
 * The map of one of the customer's own orders. The delivery person's phone number and place are
 * given only while they are bringing it.
 */
create or replace function public.get_order_tracking(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', orders.status,
    'shop_lat', shop.shop_lat,
    'shop_lng', shop.shop_lng,
    'home_lat', orders.delivery_lat,
    'home_lng', orders.delivery_lng,
    'picked_up_at', orders.picked_up_at,
    'person_name', staff.full_name,
    'person_phone', case when orders.status = 'out_for_delivery' then staff.phone end,
    'lat', place.lat,
    'lng', place.lng,
    'accuracy', place.accuracy,
    'seen_at', place.updated_at,
    'now', now()
  )
  from public.orders
  join public.profiles on profiles.id = orders.customer_id and profiles.auth_user_id = auth.uid()
  join public.business_profiles as shop on shop.id = orders.business_id
  left join public.delivery_staff as staff on staff.id = orders.delivery_staff_id
  left join public.delivery_locations as place
    on place.staff_id = orders.delivery_staff_id
    and orders.status = 'out_for_delivery'
    and orders.picked_up_at is not null
  where orders.id = p_order_id;
$$;

-- 6. Who may call what -----------------------------------------------------------------------

do $$
declare
  v_function text;
begin
  foreach v_function in array array[
    'get_delivery_team()',
    'add_delivery_person(text, text)',
    'reset_delivery_code(uuid)',
    'remove_delivery_person(uuid)',
    'set_shop_pin(double precision, double precision)',
    'assign_delivery(uuid, uuid)',
    'join_delivery_team_with_code(text)',
    'leave_delivery_team(uuid)',
    'get_delivery_dashboard()',
    'start_delivery(uuid)',
    'share_delivery_location(uuid, double precision, double precision, double precision)',
    'stop_delivery_location(uuid)',
    'verify_delivery_otp(uuid, text)',
    'place_order_with_pin(jsonb, text, text, text, text, text, numeric, uuid, text, numeric, text, double precision, double precision)',
    'get_order_tracking(uuid)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', v_function);
    execute format('grant execute on function public.%s to authenticated', v_function);
  end loop;
end;
$$;

notify pgrst, 'reload schema';
