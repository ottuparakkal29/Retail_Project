-- Billing: one open bill per shop, shared by every device signed in to that shop, so an item
-- scanned on the phone appears on the laptop. Needs 20261226010000_complete_sale.sql.
-- Safe to run more than once.
create table if not exists public.bill_items (
  business_id uuid not null references public.business_profiles (id) on delete cascade,
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  -- Items taken off the bill stay as 0: live updates cannot be limited to one shop for deletes.
  quantity integer not null check (quantity >= 0),
  added_at timestamptz not null default clock_timestamp(),
  primary key (business_id, variant_id)
);

-- A shop can only read its own bill. Every change goes through the functions below.
alter table public.bill_items enable row level security;
revoke all on public.bill_items from anon, authenticated;
grant select on public.bill_items to authenticated;

drop policy if exists "Businesses can read their own bill" on public.bill_items;
create policy "Businesses can read their own bill"
  on public.bill_items
  for select
  to authenticated
  using (business_id = (select public.inventory_business_id()));

-- The signed-in shop, holding its bill until the transaction ends so that changes from two
-- devices happen one after the other.
create or replace function public.lock_own_bill()
returns uuid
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
  perform pg_advisory_xact_lock(hashtextextended('bill:' || v_business_id::text, 0));
  return v_business_id;
end;
$$;

revoke execute on function public.lock_own_bill() from public, anon, authenticated;

-- Add (or with a negative number, take off) units of one item.
create or replace function public.change_bill_item(p_variant_id uuid, p_delta integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.lock_own_bill();
  v_stock numeric;
  v_quantity integer;
begin
  select product_variants.stock_quantity into v_stock
  from public.product_variants
  where product_variants.id = p_variant_id
    and product_variants.business_id = v_business_id
    and product_variants.is_active;
  if not found then
    raise exception 'This item is no longer in your shop' using detail = 'NOT_FOUND';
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
end;
$$;

-- Sell the bill and empty it. p_items is the bill as the cashier sees it: if another device has
-- changed or already sold it, nothing is sold.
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
  v_result jsonb;
begin
  select jsonb_object_agg(item ->> 'variant_id', (item ->> 'quantity')::integer) into v_shown
  from jsonb_array_elements(p_items) as item;

  select jsonb_object_agg(bill_items.variant_id::text, bill_items.quantity) into v_current
  from public.bill_items
  join public.product_variants on product_variants.id = bill_items.variant_id
  where bill_items.business_id = v_business_id
    and bill_items.quantity > 0
    and product_variants.is_active;

  if v_shown is distinct from v_current then
    raise exception 'The bill was changed on another device. Check it and try again.'
      using detail = 'BILL_CHANGED';
  end if;

  v_result := public.complete_sale(p_items);
  perform public.clear_bill();
  return v_result;
end;
$$;

revoke execute on function public.change_bill_item(uuid, integer) from public, anon;
revoke execute on function public.clear_bill() from public, anon;
revoke execute on function public.complete_bill(jsonb) from public, anon;
grant execute on function public.change_bill_item(uuid, integer) to authenticated;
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
      and tablename = 'bill_items'
  ) then
    alter publication supabase_realtime add table public.bill_items;
  end if;
end;
$$;

notify pgrst, 'reload schema';
