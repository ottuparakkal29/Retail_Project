-- Billing: the customer's name and phone number, a saved record of every bill, and whether a
-- phone is connected as the scanner. Needs 20261226040000_shared_bill.sql.
-- Safe to run more than once.
create table if not exists public.open_bills (
  business_id uuid primary key references public.business_profiles (id) on delete cascade,
  is_started boolean not null default false,
  customer_name text,
  customer_phone text,
  phone_seen_at timestamptz
);

create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.business_profiles (id) on delete cascade,
  customer_name text,
  customer_phone text,
  -- Copied, so an old bill stays right when a product is renamed, repriced or removed.
  items jsonb not null,
  unit_count integer not null,
  total_rupees numeric(12, 2) not null,
  created_at timestamptz not null default now()
);
create index if not exists sales_business_created_idx
  on public.sales (business_id, created_at desc);

-- A shop can only read its own rows. Every change goes through the functions below.
alter table public.open_bills enable row level security;
alter table public.sales enable row level security;
revoke all on public.open_bills from anon, authenticated;
revoke all on public.sales from anon, authenticated;
grant select on public.open_bills to authenticated;
grant select on public.sales to authenticated;

drop policy if exists "Businesses can read their own open bill" on public.open_bills;
create policy "Businesses can read their own open bill"
  on public.open_bills
  for select
  to authenticated
  using (business_id = (select public.inventory_business_id()));

drop policy if exists "Businesses can read their own sales" on public.sales;
create policy "Businesses can read their own sales"
  on public.sales
  for select
  to authenticated
  using (business_id = (select public.inventory_business_id()));

-- Start a bill, or correct the customer on the open one. Both details are optional.
create or replace function public.start_bill(p_name text, p_phone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.lock_own_bill();
  v_name text := nullif(btrim(p_name), '');
  v_phone text := nullif(btrim(p_phone), '');
begin
  if length(v_name) > 100 then
    raise exception 'The customer name is too long' using detail = 'INVALID_NAME';
  end if;
  if v_phone !~ '^[0-9]{10}$' then
    raise exception 'Enter a 10-digit phone number' using detail = 'INVALID_PHONE';
  end if;
  insert into public.open_bills (business_id, is_started, customer_name, customer_phone)
  values (v_business_id, true, v_name, v_phone)
  on conflict (business_id) do update
  set is_started = true,
      customer_name = excluded.customer_name,
      customer_phone = excluded.customer_phone;
end;
$$;

-- The open bill. A phone being used as the scanner passes true, which shows it as connected.
create or replace function public.get_bill(p_is_scanner boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.inventory_business_id();
begin
  if v_business_id is null then
    raise exception 'Only business accounts can use billing' using detail = 'NOT_A_BUSINESS';
  end if;

  if p_is_scanner then
    insert into public.open_bills as existing (business_id, phone_seen_at)
    values (v_business_id, now())
    on conflict (business_id) do update
    set phone_seen_at = excluded.phone_seen_at
    -- Each write is sent to every device, which then loads the bill again.
    where existing.phone_seen_at is null
      or existing.phone_seen_at < now() - interval '5 seconds';
  end if;

  return jsonb_build_object(
    'is_started', false,
    'customer_name', null,
    'customer_phone', null,
    'phone_connected', false
  ) || coalesce((
    select jsonb_build_object(
      'is_started', open_bills.is_started,
      'customer_name', open_bills.customer_name,
      'customer_phone', open_bills.customer_phone,
      'phone_connected', coalesce(open_bills.phone_seen_at > now() - interval '12 seconds', false)
    )
    from public.open_bills
    where open_bills.business_id = v_business_id
  ), '{}'::jsonb) || jsonb_build_object('items', coalesce((
    select jsonb_agg(
      jsonb_build_object('variant_id', bill_items.variant_id, 'quantity', bill_items.quantity)
      order by bill_items.added_at, bill_items.variant_id
    )
    from public.bill_items
    where bill_items.business_id = v_business_id
      and bill_items.quantity > 0
  ), '[]'::jsonb));
end;
$$;

-- Empties the bill and forgets its customer.
create or replace function public.clear_bill()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.lock_own_bill();
begin
  update public.bill_items
  set quantity = 0
  where bill_items.business_id = v_business_id
    and bill_items.quantity > 0;

  update public.open_bills
  set is_started = false, customer_name = null, customer_phone = null
  where open_bills.business_id = v_business_id
    and open_bills.is_started;
end;
$$;

-- Sell the bill, save it with its customer, and empty it. p_items is the bill as the cashier
-- sees it: if another device has changed or already sold it, nothing is sold.
create or replace function public.complete_bill(p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.lock_own_bill();
  v_shown jsonb;
  v_current jsonb;
  v_items jsonb;
  v_units integer;
  v_total numeric;
  v_result jsonb;
begin
  select jsonb_object_agg(item ->> 'variant_id', (item ->> 'quantity')::integer) into v_shown
  from jsonb_array_elements(p_items) as item;

  select
    jsonb_object_agg(bill_items.variant_id::text, bill_items.quantity),
    jsonb_agg(
      jsonb_build_object(
        'variant_id', bill_items.variant_id,
        'name', products.name,
        'label', product_variants.label,
        'price', product_variants.price_rupees,
        'quantity', bill_items.quantity
      )
      order by bill_items.added_at, bill_items.variant_id
    ),
    sum(bill_items.quantity),
    sum(bill_items.quantity * product_variants.price_rupees)
  into v_current, v_items, v_units, v_total
  from public.bill_items
  join public.product_variants on product_variants.id = bill_items.variant_id
  join public.products on products.id = product_variants.product_id
  where bill_items.business_id = v_business_id
    and bill_items.quantity > 0
    and product_variants.is_active;

  if v_shown is distinct from v_current then
    raise exception 'The bill was changed on another device. Check it and try again.'
      using detail = 'BILL_CHANGED';
  end if;

  v_result := public.complete_sale(p_items);

  insert into public.sales (
    business_id, customer_name, customer_phone, items, unit_count, total_rupees
  )
  select v_business_id, customer.customer_name, customer.customer_phone, v_items, v_units, v_total
  from (select 1) as one_row
  left join public.open_bills as customer on customer.business_id = v_business_id;

  perform public.clear_bill();
  return v_result;
end;
$$;

revoke execute on function public.start_bill(text, text) from public, anon;
revoke execute on function public.get_bill(boolean) from public, anon;
revoke execute on function public.clear_bill() from public, anon;
revoke execute on function public.complete_bill(jsonb) from public, anon;
grant execute on function public.start_bill(text, text) to authenticated;
grant execute on function public.get_bill(boolean) to authenticated;
grant execute on function public.clear_bill() to authenticated;
grant execute on function public.complete_bill(jsonb) to authenticated;

-- Live updates between devices.
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'open_bills'
  ) then
    alter publication supabase_realtime add table public.open_bills;
  end if;
end;
$$;

notify pgrst, 'reload schema';
