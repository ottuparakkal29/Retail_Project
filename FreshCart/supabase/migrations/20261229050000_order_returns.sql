-- Returns of online orders: money back or a new item in exchange.
-- Needs 20261229040000_approvals_and_profiles.sql. Safe to run more than once.
-- The order itself never changes. A refund counts on the day it is given.
begin;

-- How many days after the delivery a customer can ask. 0 when the shop takes nothing back.
alter table public.business_profiles add column if not exists return_days integer not null default 3;
alter table public.business_profiles drop constraint if exists business_profiles_return_days_check;
alter table public.business_profiles add constraint business_profiles_return_days_check
  check (return_days between 0 and 30);

-- 1. A refund belongs to a shop bill or to an online order.
alter table public.refunds alter column sale_id drop not null;
alter table public.refunds
  add column if not exists order_id uuid references public.orders (id) on delete cascade;
-- The delivery and handling charge given back. Already part of amount_rupees.
alter table public.refunds add column if not exists charges_rupees numeric(12, 2) not null default 0;
alter table public.refunds drop constraint if exists refunds_one_origin;
alter table public.refunds
  add constraint refunds_one_origin check (num_nonnulls(sale_id, order_id) = 1);
create index if not exists refunds_order_idx on public.refunds (order_id);

-- 2. The returns.
create table if not exists public.order_returns (
  -- Made by the page, so sending the same request twice makes one return.
  id uuid primary key,
  business_id uuid not null references public.business_profiles (id) on delete cascade,
  order_id uuid not null references public.orders (id) on delete cascade,
  return_year integer not null,
  return_seq integer not null,
  return_number text generated always as (
    'RT-' || return_year || '-' || lpad(return_seq::text, greatest(4, length(return_seq::text)), '0')
  ) stored,
  kind text not null check (kind in ('refund', 'replace')),
  -- approved: the item is still with the customer. collected: the shop has it, the money is due.
  status text not null default 'requested'
    check (status in ('requested', 'approved', 'collected', 'completed', 'rejected', 'cancelled')),
  reason text not null
    check (reason in ('damaged', 'expired', 'wrong_item', 'missing', 'quality', 'changed_mind')),
  note text,
  -- Copied from the order: order_item_id, variant_id, name, label, quantity.
  items jsonb not null,
  photos text[] not null default '{}',
  refund_to text not null default 'cash' check (refund_to in ('cash', 'upi')),
  upi_id text,
  -- The customer reads it out when the item is taken or exchanged.
  code text not null,
  wrong_code_count integer not null default 0,
  staff_id uuid references public.delivery_staff (id) on delete set null,
  -- From the shop to the customer.
  message text,
  -- What happened to the old item; null until the shop has said it.
  is_restocked boolean,
  refund_id uuid references public.refunds (id) on delete set null,
  step_times jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create unique index if not exists order_returns_number_idx
  on public.order_returns (business_id, return_year, return_seq);
create index if not exists order_returns_order_idx on public.order_returns (order_id);
create index if not exists order_returns_staff_idx on public.order_returns (staff_id);
-- Only reached through the functions below: the shop must not see the customer's code.
alter table public.order_returns enable row level security;
revoke all on public.order_returns from anon, authenticated;

create or replace function public.is_shop_fault(p_reason text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_reason in ('damaged', 'expired', 'wrong_item', 'missing');
$$;

-- What a refund of these items gives back right now, and the items as they go on the refund.
create or replace function public.order_refund_quote(
  p_order_id uuid,
  p_items jsonb,
  p_reason text,
  out items jsonb,
  out unit_count integer,
  -- Before the last refund is made to fit.
  out exact numeric,
  out item_amount numeric,
  out charges numeric,
  out is_too_many boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with bill as (
    select orders.*, least(orders.discount_amount, orders.subtotal) as coupon
    from public.orders where orders.id = p_order_id
  ), lines as (
    select
      order_items.*,
      order_items.quantity::integer as sold,
      -- Without its share of the coupon.
      round(order_items.total_price
        - bill.coupon * order_items.total_price / nullif(bill.subtotal, 0), 2) as paid,
      order_item_costs.cost_rupees,
      coalesce((
        select sum((back ->> 'quantity')::integer)
        from public.refunds, jsonb_array_elements(refunds.items) as back
        where refunds.order_id = p_order_id and back ->> 'order_item_id' = order_items.id::text
      ), 0)::integer as returned,
      coalesce((
        select (chosen ->> 'quantity')::integer from jsonb_array_elements(p_items) as chosen
        where chosen ->> 'order_item_id' = order_items.id::text
      ), 0) as units
    from bill
    join public.order_items on order_items.order_id = bill.id
    left join public.order_item_costs on order_item_costs.order_item_id = order_items.id
  ), amounts as (
    -- Rounding the running total keeps several refunds of one item adding up to what was paid.
    select lines.*,
      round(lines.paid * (lines.returned + lines.units) / lines.sold, 2)
        - round(lines.paid * lines.returned / lines.sold, 2) as amount
    from lines where lines.sold > 0
  ), added as (
    select
      jsonb_agg(
        jsonb_build_object(
          'order_item_id', amounts.id,
          'variant_id', amounts.variant_id,
          'name', amounts.product_name,
          'label', coalesce(amounts.variant_label, ''),
          'price', amounts.unit_price,
          'quantity', amounts.units,
          'amount', amounts.amount,
          'gst_rate', amounts.gst_rate,
          'hsn_code', amounts.hsn_code,
          'cost', amounts.cost_rupees
        )
        order by amounts.created_at, amounts.id
      ) filter (where amounts.units > 0) as items,
      sum(amounts.units)::integer as units,
      sum(amounts.amount) as exact,
      bool_and(amounts.returned + amounts.units = amounts.sold) as is_all,
      bool_or(amounts.returned + amounts.units > amounts.sold) as is_too_many
    from amounts
  ), before as (
    select
      coalesce(sum(refunds.amount_rupees - refunds.charges_rupees), 0) as amount,
      coalesce(bool_and(public.is_shop_fault(order_returns.reason)), true) as is_fault
    from public.refunds
    left join public.order_returns on order_returns.refund_id = refunds.id
    where refunds.order_id = p_order_id
  )
  select
    added.items,
    added.units,
    added.exact,
    case when added.is_all then bill.subtotal - bill.coupon - before.amount
      else least(added.exact, bill.subtotal - bill.coupon - before.amount) end,
    -- Only when the whole order came back, all of it because of the shop. A tip is never returned.
    case when added.is_all and before.is_fault and public.is_shop_fault(p_reason)
      then bill.delivery_charge + bill.handling_fee else 0 end,
    added.is_too_many
  from bill, added, before;
$$;

-- What the customer and the shop both see of a return.
create or replace function public.order_return_details(p_return public.order_returns)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_return.id,
    'return_number', p_return.return_number,
    'order_id', p_return.order_id,
    'order_number', orders.order_number,
    'fulfillment_type', orders.fulfillment_type,
    'kind', p_return.kind,
    'status', p_return.status,
    'reason', p_return.reason,
    'note', p_return.note,
    'items', p_return.items,
    'photos', to_jsonb(p_return.photos),
    'refund_to', p_return.refund_to,
    'upi_id', p_return.upi_id,
    'message', p_return.message,
    'step_times', p_return.step_times,
    'staff_name', delivery_staff.full_name,
    -- What was given, or what would be given now.
    'amount', case when p_return.kind = 'refund'
      then coalesce(refunds.amount_rupees, quote.item_amount + quote.charges) end,
    'charges', case when p_return.kind = 'refund'
      then coalesce(refunds.charges_rupees, quote.charges) end,
    'refund_number', refunds.refund_number,
    'paid_by', refunds.payment_method
  )
  from public.orders
  left join public.delivery_staff on delivery_staff.id = p_return.staff_id
  left join public.refunds on refunds.id = p_return.refund_id
  left join lateral public.order_refund_quote(orders.id, p_return.items, p_return.reason) as quote
    on refunds.id is null
  where orders.id = p_return.order_id;
$$;

-- 3. The customer.
create or replace function public.request_order_return(
  p_id uuid,
  p_order_id uuid,
  p_kind text,
  p_reason text,
  p_note text,
  -- Each with the order_item_id and the quantity.
  p_items jsonb,
  p_photos text[],
  p_refund_to text,
  p_upi_id text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_days integer;
  v_items jsonb;
  v_note text := nullif(btrim(p_note), '');
  v_upi_id text := nullif(lower(btrim(p_upi_id)), '');
  v_photos text[] := coalesce(p_photos, '{}');
  v_year integer := public.current_bill_year();
begin
  -- Two requests for one order wait for each other.
  select orders.* into v_order from public.orders
  join public.profiles on profiles.id = orders.customer_id and profiles.auth_user_id = auth.uid()
  where orders.id = p_order_id
  for update of orders;
  if not found then
    raise exception 'This order was not found' using detail = 'NOT_FOUND';
  end if;
  if exists (
    select 1 from public.order_returns
    where order_returns.id = p_id and order_returns.order_id = p_order_id
  ) then
    return;
  end if;

  if v_order.status <> 'delivered' then
    raise exception 'You can return items after they have reached you' using detail = 'NOT_DELIVERED';
  end if;
  select business_profiles.return_days into v_days from public.business_profiles
  where business_profiles.id = v_order.business_id;
  if v_days = 0 then
    raise exception 'This shop does not take returns' using detail = 'RETURNS_OFF';
  end if;
  if now() > coalesce((v_order.status_times ->> 'delivered')::timestamptz, v_order.updated_at)
    + make_interval(days => v_days) then
    raise exception 'The time to return this order is over' using detail = 'TOO_LATE';
  end if;

  if p_id is null or p_kind is null or p_kind not in ('refund', 'replace')
    or p_reason is null or p_reason not in
      ('damaged', 'expired', 'wrong_item', 'missing', 'quality', 'changed_mind') then
    raise exception 'Choose what is wrong and what you want' using detail = 'INVALID_CHOICE';
  end if;
  if length(v_note) > 300 then
    raise exception 'The note is too long' using detail = 'INVALID_NOTE';
  end if;
  if cardinality(v_photos) > 3 or exists (
    select 1 from unnest(v_photos) as photo
    where photo is null or split_part(photo, '/', 1) <> auth.uid()::text or not exists (
      select 1 from storage.objects where bucket_id = 'return-photos' and name = photo
    )
  ) then
    raise exception 'Add up to 3 photos' using detail = 'INVALID_PHOTOS';
  end if;
  if p_reason in ('damaged', 'expired', 'wrong_item') and cardinality(v_photos) = 0 then
    raise exception 'Add a photo of the item' using detail = 'PHOTO_NEEDED';
  end if;
  if p_kind = 'refund' and (
    p_refund_to is null or p_refund_to not in ('cash', 'upi')
    or (p_refund_to = 'upi' and coalesce(v_upi_id, '') !~ '^[a-z0-9._-]{2,64}@[a-z0-9.-]{2,64}$')
  ) then
    raise exception 'Enter your UPI ID, for example name@okaxis' using detail = 'INVALID_UPI';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0
    or exists (
      select 1 from jsonb_array_elements(p_items) as item
      where coalesce((item ->> 'quantity')::numeric, 0) < 1
        or (item ->> 'quantity')::numeric % 1 <> 0
        or not exists (
          select 1 from public.order_items
          where order_items.order_id = p_order_id
            and order_items.id::text = item ->> 'order_item_id'
        )
    )
    or (select count(distinct item ->> 'order_item_id') from jsonb_array_elements(p_items) as item)
      <> jsonb_array_length(p_items) then
    raise exception 'Choose what you want to return' using detail = 'INVALID_QUANTITY';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_items) as item
    join public.order_items on order_items.id::text = item ->> 'order_item_id'
    where (item ->> 'quantity')::numeric + coalesce((
      select sum((back ->> 'quantity')::integer)
      from public.order_returns, jsonb_array_elements(order_returns.items) as back
      where order_returns.order_id = p_order_id
        and order_returns.status not in ('rejected', 'cancelled')
        and back ->> 'order_item_id' = order_items.id::text
    ), 0) > order_items.quantity
  ) then
    raise exception 'You already asked to return this item' using detail = 'ALREADY_RETURNED';
  end if;
  if (select count(*) from public.order_returns where order_returns.order_id = p_order_id) >= 20 then
    raise exception 'Too many requests for this order. Please call the shop.'
      using detail = 'TOO_MANY';
  end if;

  select jsonb_agg(
    jsonb_build_object(
      'order_item_id', order_items.id,
      'variant_id', order_items.variant_id,
      'name', order_items.product_name,
      'label', coalesce(order_items.variant_label, ''),
      'quantity', (item ->> 'quantity')::integer
    )
    order by order_items.created_at, order_items.id
  )
  into v_items
  from jsonb_array_elements(p_items) as item
  join public.order_items on order_items.id::text = item ->> 'order_item_id';

  -- One new return of a shop at a time, so that the numbers follow each other.
  perform pg_advisory_xact_lock(hashtextextended('return:' || v_order.business_id::text, 0));
  insert into public.order_returns (
    id, business_id, order_id, return_year, return_seq, kind, reason, note, items, photos,
    refund_to, upi_id, code, step_times
  )
  select p_id, v_order.business_id, p_order_id, v_year,
    coalesce(max(order_returns.return_seq), 0) + 1, p_kind, p_reason, v_note, v_items, v_photos,
    case when p_kind = 'refund' then p_refund_to else 'cash' end,
    case when p_kind = 'refund' and p_refund_to = 'upi' then v_upi_id end,
    lpad(((('x' || left(md5(gen_random_uuid()::text), 7))::bit(28)::integer) % 10000)::text, 4, '0'),
    jsonb_build_object('requested', now())
  from public.order_returns
  where order_returns.business_id = v_order.business_id and order_returns.return_year = v_year;
end;
$$;

create or replace function public.cancel_order_return(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.order_returns
  set status = 'cancelled', step_times = step_times || jsonb_build_object('cancelled', now())
  where order_returns.id = p_id and order_returns.status = 'requested' and exists (
    select 1 from public.orders
    join public.profiles on profiles.id = orders.customer_id and profiles.auth_user_id = auth.uid()
    where orders.id = order_returns.order_id
  );
  if not found then
    raise exception 'The shop has already answered. Please call the shop.'
      using detail = 'ALREADY_ANSWERED';
  end if;
end;
$$;

-- The customer's returns, and until when each delivered order can be returned.
create or replace function public.get_my_returns()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select orders.id, orders.status, business_profiles.business_name, business_profiles.return_days,
      coalesce((orders.status_times ->> 'delivered')::timestamptz, orders.updated_at) as delivered_at
    from public.orders
    join public.profiles on profiles.id = orders.customer_id and profiles.auth_user_id = auth.uid()
    join public.business_profiles on business_profiles.id = orders.business_id
  )
  select jsonb_build_object(
    'returns', coalesce((
      select jsonb_agg(
        public.order_return_details(order_returns) || jsonb_build_object(
          'shop_name', mine.business_name,
          'code', case when order_returns.status = 'approved' then order_returns.code end
        )
        order by order_returns.created_at desc, order_returns.id
      )
      from public.order_returns join mine on mine.id = order_returns.order_id
    ), '[]'::jsonb),
    'until', coalesce((
      select jsonb_object_agg(mine.id, mine.delivered_at + make_interval(days => mine.return_days))
      from mine
      where mine.status = 'delivered' and mine.return_days > 0
        and mine.delivered_at + make_interval(days => mine.return_days) > now()
    ), '{}'::jsonb)
  );
$$;

-- 4. The shop.
create or replace function public.set_return_days(p_days integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.require_business_id();
begin
  if p_days is null or p_days not between 0 and 30 then
    raise exception 'Choose 0 to 30 days' using detail = 'INVALID_DAYS';
  end if;
  update public.business_profiles set return_days = p_days
  where business_profiles.id = v_business_id;
end;
$$;

-- Every open return and the latest finished ones, newest first. Without the customer's code.
create or replace function public.get_shop_returns()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with shop as (
    select business_profiles.id, business_profiles.return_days from public.business_profiles
    where business_profiles.id = public.inventory_business_id()
  ), listed as (
    select order_returns.id,
      order_returns.status in ('requested', 'approved', 'collected')
        or (order_returns.status = 'completed' and order_returns.is_restocked is null) as is_open,
      row_number() over (
        partition by order_returns.status in ('completed', 'rejected', 'cancelled')
        order by order_returns.created_at desc
      ) as position
    from public.order_returns join shop on shop.id = order_returns.business_id
  )
  select jsonb_build_object(
    'days', shop.return_days,
    'returns', coalesce((
      select jsonb_agg(
        public.order_return_details(order_returns) || jsonb_build_object(
          'staff_id', order_returns.staff_id,
          'is_restocked', order_returns.is_restocked,
          'customer_name', orders.customer_name,
          'customer_phone', orders.customer_phone,
          'address', orders.delivery_address,
          -- Only asked for a replacement that the shop has not answered yet.
          'can_replace', order_returns.kind = 'replace' and order_returns.status = 'requested'
            and not exists (
              select 1 from jsonb_array_elements(order_returns.items) as item
              left join public.product_variants
                on product_variants.id = (item ->> 'variant_id')::uuid
              where coalesce(
                product_variants.stock_quantity - public.expired_units(product_variants.id), 0
              ) < (item ->> 'quantity')::integer
            )
        )
        order by order_returns.created_at desc, order_returns.id
      )
      from listed
      join public.order_returns on order_returns.id = listed.id
      join public.orders on orders.id = order_returns.order_id
      where listed.is_open or listed.position <= 100
    ), '[]'::jsonb)
  )
  from shop;
$$;

-- The shop's return, locked until the end of the change.
create or replace function public.lock_shop_return(p_id uuid)
returns public.order_returns
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.require_business_id();
  v_return public.order_returns;
begin
  select * into v_return from public.order_returns
  where order_returns.id = p_id and order_returns.business_id = v_business_id
  for update;
  if not found then
    raise exception 'This return was not found' using detail = 'NOT_FOUND';
  end if;
  return v_return;
end;
$$;

-- Adds the items to the stock (1) or takes them out (-1). Returns what the page has to show.
create or replace function public.move_return_stock(p_items jsonb, p_sign integer, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.require_business_id();
  v_line record;
  v_changes jsonb := '[]'::jsonb;
begin
  -- Always the same order as a sale, so the two cannot block each other.
  for v_line in
    select product_variants.id, sum((item ->> 'quantity')::integer) as quantity
    from jsonb_array_elements(p_items) as item
    -- Items deleted from the shop since then are left out.
    join public.product_variants on product_variants.id = (item ->> 'variant_id')::uuid
    where product_variants.business_id = v_business_id
    group by product_variants.id
    order by product_variants.id
  loop
    v_changes := v_changes || jsonb_build_array(
      public.adjust_variant_stock(v_line.id, p_sign * v_line.quantity, p_reason)
    );
  end loop;
  return v_changes;
end;
$$;

-- Accepts or refuses a request, or stops a return that was accepted. A replacement can be answered
-- with money back. The new item leaves the stock as soon as it is promised.
create or replace function public.decide_order_return(
  p_id uuid,
  p_approve boolean,
  p_kind text,
  p_message text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_return public.order_returns := public.lock_shop_return(p_id);
  v_message text := nullif(btrim(p_message), '');
  v_kind text := v_return.kind;
  v_changes jsonb := '[]'::jsonb;
begin
  if p_approve is null then
    raise exception 'Accept it or refuse it' using detail = 'INVALID_CHOICE';
  end if;
  if length(v_message) > 300 then
    raise exception 'The message is too long' using detail = 'INVALID_NOTE';
  end if;
  if v_return.status = (case when p_approve then 'approved' else 'rejected' end) then
    return v_changes;
  end if;

  if p_approve then
    if v_return.status <> 'requested' then
      raise exception 'This return has changed. Look at it again.' using detail = 'RETURN_CHANGED';
    end if;
    if p_kind = 'refund' then
      v_kind := 'refund';
    elsif p_kind is distinct from v_kind then
      raise exception 'The customer asked for the money back' using detail = 'INVALID_CHOICE';
    end if;
    if v_kind = 'replace' then
      -- Locked first, so that nobody buys the last one in between.
      perform 1 from public.product_variants
      where product_variants.id in (
        select (item ->> 'variant_id')::uuid from jsonb_array_elements(v_return.items) as item
      )
      order by product_variants.id for update;
      if exists (
        select 1
        from (
          select item ->> 'variant_id' as variant_id, sum((item ->> 'quantity')::integer) as quantity
          from jsonb_array_elements(v_return.items) as item group by 1
        ) as wanted
        left join public.product_variants on product_variants.id = wanted.variant_id::uuid
          and product_variants.business_id = v_return.business_id
        where coalesce(
          product_variants.stock_quantity - public.expired_units(product_variants.id), 0
        ) < wanted.quantity
      ) then
        raise exception 'There is not enough in stock to replace it. Give the money back instead.'
          using detail = 'INSUFFICIENT_STOCK';
      end if;
      v_changes := public.move_return_stock(v_return.items, -1, 'ADJUSTMENT');
    end if;
  else
    if v_return.status not in ('requested', 'approved') then
      raise exception 'This return has changed. Look at it again.' using detail = 'RETURN_CHANGED';
    end if;
    if v_message is null then
      raise exception 'Tell the customer why' using detail = 'MESSAGE_NEEDED';
    end if;
    if v_return.status = 'approved' and v_kind = 'replace' then
      v_changes := public.move_return_stock(v_return.items, 1, 'RETURN');
    end if;
  end if;

  update public.order_returns
  set status = case when p_approve then 'approved' else 'rejected' end,
    kind = v_kind,
    message = v_message,
    staff_id = null,
    step_times = step_times || jsonb_build_object(
      case when p_approve then 'approved' else 'rejected' end, now()
    )
  where order_returns.id = p_id;
  return v_changes;
end;
$$;

-- Gives the job to a deliveryman; null when the shop does it itself.
create or replace function public.assign_order_return(p_id uuid, p_staff_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.require_business_id();
  v_return public.order_returns;
  v_is_online boolean;
begin
  if p_staff_id is not null then
    -- Also waits for this person being removed right now.
    select delivery_staff.is_online into v_is_online from public.delivery_staff
    where delivery_staff.id = p_staff_id and delivery_staff.business_id = v_business_id
      and delivery_staff.is_active and delivery_staff.user_id is not null
    for update;
    if not found then
      raise exception 'This person has not joined your team yet' using detail = 'NOT_JOINED';
    end if;
  end if;
  v_return := public.lock_shop_return(p_id);
  if v_return.status <> 'approved' then
    raise exception 'This return has changed. Look at it again.' using detail = 'RETURN_CHANGED';
  end if;
  if v_return.staff_id is not distinct from p_staff_id then
    return;
  end if;
  if not v_is_online then
    raise exception 'This person is offline today' using detail = 'OFFLINE';
  end if;
  if exists (
    select 1 from public.orders
    where orders.id = v_return.order_id and orders.fulfillment_type <> 'delivery'
  ) then
    raise exception 'The customer brings this one to the shop' using detail = 'IS_PICKUP';
  end if;
  update public.order_returns set staff_id = p_staff_id, wrong_code_count = 0
  where order_returns.id = p_id;
end;
$$;

-- The item was taken, or exchanged for the new one. The deliveryman always needs the customer's
-- code. The shop needs it only for an exchange, as it still has to give the money otherwise.
-- A wrong code is an answer and not an error, so that it stays counted.
create or replace function public.collect_order_return(p_id uuid, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_return public.order_returns;
  v_is_staff boolean;
begin
  select * into v_return from public.order_returns
  where order_returns.id = p_id for update;
  v_is_staff := found and public.owns_delivery_staff(v_return.staff_id);
  if not v_is_staff
    and v_return.business_id is distinct from public.inventory_business_id()
    or v_return.id is null then
    return jsonb_build_object('success', false, 'message', 'This return is not yours any more.');
  end if;
  if v_return.status <> 'approved' then
    return jsonb_build_object('success', false, 'message', 'This return is already finished.');
  end if;
  if v_is_staff or v_return.kind = 'replace' then
    if v_is_staff and v_return.wrong_code_count >= 5 then
      return jsonb_build_object(
        'success', false, 'message', 'Too many wrong codes. Ask the shop to finish this return.'
      );
    end if;
    if btrim(p_code) is distinct from v_return.code then
      update public.order_returns set wrong_code_count = wrong_code_count + 1
      where order_returns.id = p_id;
      return jsonb_build_object(
        'success', false,
        'message', 'That code is not right. Ask the customer to read it again.'
      );
    end if;
  end if;
  update public.order_returns
  set status = case kind when 'refund' then 'collected' else 'completed' end,
    step_times = step_times || case kind
      when 'refund' then jsonb_build_object('collected', now())
      else jsonb_build_object('collected', now(), 'completed', now())
    end
  where order_returns.id = p_id;
  return jsonb_build_object('success', true);
end;
$$;

-- Gives the money back. p_amount is what the shop sees: if it is different by now, nothing happens.
create or replace function public.refund_order_return(
  p_id uuid,
  p_amount numeric,
  p_payment_method text,
  p_is_restocked boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.require_business_id();
  v_year integer := public.current_bill_year();
  v_return public.order_returns;
  v_quote record;
  v_refund_id uuid;
begin
  -- One refund at a time, together with refund_sale, so that the numbers follow each other.
  perform pg_advisory_xact_lock(hashtextextended('refund:' || v_business_id::text, 0));
  v_return := public.lock_shop_return(p_id);
  if v_return.refund_id is not null then
    return '[]'::jsonb;
  end if;
  if v_return.kind <> 'refund' or v_return.status not in ('approved', 'collected') then
    raise exception 'This return has changed. Look at it again.' using detail = 'RETURN_CHANGED';
  end if;
  if p_payment_method is null or p_payment_method not in ('cash', 'upi') then
    raise exception 'Choose cash or UPI' using detail = 'INVALID_PAYMENT_METHOD';
  end if;
  if p_is_restocked is null then
    raise exception 'Choose if the items go back in stock' using detail = 'INVALID_STOCK_CHOICE';
  end if;
  select * into v_quote
  from public.order_refund_quote(v_return.order_id, v_return.items, v_return.reason);
  if v_quote.is_too_many then
    raise exception 'These items are already returned' using detail = 'ALREADY_RETURNED';
  end if;
  if p_amount is distinct from v_quote.item_amount + v_quote.charges then
    raise exception 'The amount has changed. Close this, open it again and check it.'
      using detail = 'BILL_CHANGED';
  end if;

  insert into public.refunds (
    business_id, order_id, request_id, refund_year, refund_seq, items, unit_count, amount_rupees,
    charges_rupees, round_off, payment_method, is_restocked, reason
  )
  select v_business_id, v_return.order_id, p_id, v_year, coalesce(max(refunds.refund_seq), 0) + 1,
    v_quote.items, v_quote.unit_count, p_amount, v_quote.charges,
    v_quote.item_amount - v_quote.exact, p_payment_method, p_is_restocked,
    'Return ' || v_return.return_number
  from public.refunds
  where refunds.business_id = v_business_id and refunds.refund_year = v_year
  returning refunds.id into v_refund_id;
  update public.order_returns
  set status = 'completed', is_restocked = p_is_restocked, refund_id = v_refund_id,
    step_times = step_times || jsonb_build_object('completed', now())
  where order_returns.id = p_id;
  if not p_is_restocked then
    return '[]'::jsonb;
  end if;
  return public.move_return_stock(v_return.items, 1, 'RETURN');
end;
$$;

-- After an exchange: is the old item good enough to sell, or is it thrown away?
create or replace function public.settle_replaced_items(p_id uuid, p_is_restocked boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_return public.order_returns := public.lock_shop_return(p_id);
begin
  if p_is_restocked is null then
    raise exception 'Choose if the items go back in stock' using detail = 'INVALID_STOCK_CHOICE';
  end if;
  if v_return.kind <> 'replace' or v_return.status <> 'completed' then
    raise exception 'This return has changed. Look at it again.' using detail = 'RETURN_CHANGED';
  end if;
  if v_return.is_restocked is not null then
    return '[]'::jsonb;
  end if;
  update public.order_returns set is_restocked = p_is_restocked where order_returns.id = p_id;
  if not p_is_restocked then
    return '[]'::jsonb;
  end if;
  return public.move_return_stock(v_return.items, 1, 'RETURN');
end;
$$;

-- 5. Photos: the customer adds them, and only the shop of the return can see them too.
create or replace function public.can_see_return_photo(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.order_returns
    where p_path = any (order_returns.photos)
      and order_returns.business_id = public.inventory_business_id()
  );
$$;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'return-photos', 'return-photos', false, 4194304, array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;
drop policy if exists "Customers add photos of their returns" on storage.objects;
create policy "Customers add photos of their returns"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'return-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists "Customers and their shop see return photos" on storage.objects;
create policy "Customers and their shop see return photos"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'return-photos'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or public.can_see_return_photo(name)
    )
  );

-- 6. What was there already.
-- Only the refunds of counter bills are taken off the counter's totals.
create or replace function public.get_bill_totals()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with bills as (
    select
      sales.total_rupees as total,
      coalesce(sales.credit_rupees, 0) as credit,
      sales.payment_method as method
    from public.sales
    where sales.business_id = public.inventory_business_id()
  ), sold as (
    select
      count(*) as count,
      coalesce(sum(bills.total), 0) as total,
      count(*) filter (where bills.method = 'upi') as upi_count,
      coalesce(sum(bills.total - bills.credit) filter (where bills.method = 'upi'), 0) as upi,
      count(*) filter (where bills.method = 'cash') as cash_count,
      coalesce(sum(bills.total - bills.credit) filter (where bills.method = 'cash'), 0) as cash,
      count(*) filter (where bills.credit > 0) as credit_count,
      count(*) filter (where bills.method = 'credit') as unpaid_count,
      coalesce(sum(bills.credit), 0) as credit
    from bills
  ), backs as (
    select
      refunds.amount_rupees as total,
      coalesce(refunds.credit_rupees, 0) as credit,
      refunds.payment_method as method
    from public.refunds
    -- Refunds of online orders are not part of the counter's bills.
    where refunds.business_id = public.inventory_business_id() and refunds.sale_id is not null
  ), given as (
    select
      coalesce(sum(backs.total), 0) as total,
      coalesce(sum(backs.total - backs.credit) filter (where backs.method = 'upi'), 0) as upi,
      coalesce(sum(backs.total - backs.credit) filter (where backs.method = 'cash'), 0) as cash,
      coalesce(sum(backs.credit), 0) as credit
    from backs
  )
  select jsonb_build_object(
    'count', sold.count,
    'total', sold.total - given.total,
    'upi_count', sold.upi_count,
    'upi', sold.upi - given.upi,
    'cash_count', sold.cash_count,
    'cash', sold.cash - given.cash,
    'refunded', given.total,
    'credit_count', sold.credit_count,
    'credit', sold.credit - given.credit,
    'unpaid_count', sold.unpaid_count
  )
  from sold, given;
$$;

-- Without what was returned, also on the bill of an online order.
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
      'price', round((line.item ->> 'amount')::numeric / (line.item ->> 'quantity')::integer, 2)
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

-- With the returns to collect.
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
    ), '[]'::jsonb),
    -- Items to collect or exchange, then the ones done today.
    'returns', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', returns.id,
        'staff_id', returns.staff_id,
        'return_number', returns.return_number,
        'order_number', orders.order_number,
        'kind', returns.kind,
        'reason', returns.reason,
        'is_done', returns.status <> 'approved',
        'done_at', returns.step_times ->> 'collected',
        'customer_name', orders.customer_name,
        'customer_phone', case when returns.status = 'approved' then orders.customer_phone end,
        'address', orders.delivery_address,
        'lat', orders.delivery_lat,
        'lng', orders.delivery_lng,
        'items', returns.items
      ) order by returns.status <> 'approved', returns.created_at, returns.id)
      from public.order_returns as returns
      join mine on mine.id = returns.staff_id
      join public.orders on orders.id = returns.order_id
      where returns.status = 'approved'
        or (
          returns.status in ('collected', 'completed')
          and (returns.step_times ->> 'collected')::timestamptz
            >= date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'
        )
    ), '[]'::jsonb)
  );
$$;

-- Nobody leaves while they still have a return to collect.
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
  if exists (
    select 1 from public.order_returns
    where order_returns.staff_id = p_staff_id and order_returns.status = 'approved'
  ) then
    raise exception 'They still have a return to collect. Give it to someone else first.'
      using detail = 'HAS_OPEN_ORDERS';
  end if;
  update public.delivery_staff
  set is_active = false, user_id = null, pairing_code = null, paired_at = null
  where id = p_staff_id;
  delete from public.delivery_locations where staff_id = p_staff_id;
end;
$$;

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
  if exists (
    select 1 from public.order_returns
    where order_returns.staff_id = p_staff_id and order_returns.status = 'approved'
  ) then
    raise exception 'Finish your returns first, or ask the shop to give them to someone else.'
      using detail = 'HAS_OPEN_ORDERS';
  end if;
  update public.delivery_staff
  set user_id = null, paired_at = null, pairing_code = public.new_delivery_code()
  where id = p_staff_id;
  delete from public.delivery_locations where staff_id = p_staff_id;
end;
$$;

revoke execute on function public.is_shop_fault(text) from public, anon, authenticated;
revoke execute on function public.order_refund_quote(uuid, jsonb, text)
  from public, anon, authenticated;
revoke execute on function public.order_return_details(public.order_returns)
  from public, anon, authenticated;
revoke execute on function public.lock_shop_return(uuid) from public, anon, authenticated;
revoke execute on function public.move_return_stock(jsonb, integer, text)
  from public, anon, authenticated;
revoke execute on function public.request_order_return(
  uuid, uuid, text, text, text, jsonb, text[], text, text
) from public, anon;
revoke execute on function public.cancel_order_return(uuid) from public, anon;
revoke execute on function public.get_my_returns() from public, anon;
revoke execute on function public.set_return_days(integer) from public, anon;
revoke execute on function public.get_shop_returns() from public, anon;
revoke execute on function public.decide_order_return(uuid, boolean, text, text) from public, anon;
revoke execute on function public.assign_order_return(uuid, uuid) from public, anon;
revoke execute on function public.collect_order_return(uuid, text) from public, anon;
revoke execute on function public.refund_order_return(uuid, numeric, text, boolean)
  from public, anon;
revoke execute on function public.settle_replaced_items(uuid, boolean) from public, anon;
revoke execute on function public.can_see_return_photo(text) from public, anon;
grant execute on function public.request_order_return(
  uuid, uuid, text, text, text, jsonb, text[], text, text
) to authenticated;
grant execute on function public.cancel_order_return(uuid) to authenticated;
grant execute on function public.get_my_returns() to authenticated;
grant execute on function public.set_return_days(integer) to authenticated;
grant execute on function public.get_shop_returns() to authenticated;
grant execute on function public.decide_order_return(uuid, boolean, text, text) to authenticated;
grant execute on function public.assign_order_return(uuid, uuid) to authenticated;
grant execute on function public.collect_order_return(uuid, text) to authenticated;
grant execute on function public.refund_order_return(uuid, numeric, text, boolean) to authenticated;
grant execute on function public.settle_replaced_items(uuid, boolean) to authenticated;
grant execute on function public.can_see_return_photo(text) to authenticated;

notify pgrst, 'reload schema';
commit;
