-- Customers see the products of their own shops. A shop is a customer's shop when it billed
-- their phone number, when they ordered from it, or when they added it themselves.
-- Nothing in the existing tables changes. Safe to run more than once.
begin;

create table if not exists public.customer_shops (
  customer_id uuid not null references public.profiles (id) on delete cascade,
  business_id uuid not null references public.business_profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (customer_id, business_id)
);
create index if not exists customer_shops_business_idx on public.customer_shops (business_id);
create index if not exists sales_customer_phone_idx
  on public.sales (customer_phone, business_id)
  where customer_phone is not null;

-- Nobody reads or writes the table directly, only through the functions below.
alter table public.customer_shops enable row level security;
revoke all on public.customer_shops from public, anon, authenticated;

-- Every open shop, and whether it is one of the signed-in customer's. It never says why, so
-- that a phone number cannot be used to look up bills.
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
        )
    ) as product_count,
    (
      business_profiles.user_id = me.id
      or exists (select 1 from linked where linked.business_id = business_profiles.id)
    ) as is_linked
  from public.business_profiles
  cross join me
  where business_profiles.approval_status = 'approved'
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
  ) then
    raise exception 'This shop is not open on FreshCart';
  end if;
  insert into public.customer_shops (customer_id, business_id)
  values (auth.uid(), p_business_id)
  on conflict do nothing;
end;
$$;

revoke execute on function public.get_customer_shops() from public, anon;
revoke execute on function public.add_customer_shop(uuid) from public, anon;
grant execute on function public.get_customer_shops() to authenticated;
grant execute on function public.add_customer_shop(uuid) to authenticated;

commit;

notify pgrst, 'reload schema';
