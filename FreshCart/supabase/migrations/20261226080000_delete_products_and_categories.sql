-- Inventory page: delete products. Create product page: add a category.
-- Needs 20261226050000_bill_customer.sql. Safe to run more than once.

-- Delete products with all their packs, together or not at all. Bills, orders and the stock history
-- keep their own copy of the name and price. Returns the photos no other product uses.
create or replace function public.delete_products(p_product_ids uuid[])
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.inventory_business_id();
  v_in_bill text;
  v_images text[];
begin
  if v_business_id is null then
    raise exception 'Sign in with a business account to delete products'
      using errcode = '42501', detail = 'NOT_A_BUSINESS';
  end if;

  -- Packs first, the order that sales and orders lock them in.
  perform 1
  from public.product_variants
  where product_variants.product_id = any (p_product_ids)
    and product_variants.business_id = v_business_id
  order by product_variants.id
  for update;

  select products.name into v_in_bill
  from public.bill_items
  join public.product_variants on product_variants.id = bill_items.variant_id
  join public.products on products.id = product_variants.product_id
  where products.id = any (p_product_ids)
    and products.business_id = v_business_id
    and bill_items.quantity > 0
  order by products.name
  limit 1;
  if v_in_bill is not null then
    raise exception '% is on the open bill. Finish or clear the bill first.', v_in_bill
      using detail = 'PRODUCT_IN_BILL';
  end if;

  with deleted as (
    delete from public.products
    where products.id = any (p_product_ids)
      and products.business_id = v_business_id
    returning products.image_path
  )
  select array_agg(distinct deleted.image_path) into v_images
  from deleted
  where deleted.image_path is not null
    and not exists (
      select 1 from public.products
      where products.image_path = deleted.image_path
        and products.id <> all (p_product_ids)
    );
  return coalesce(v_images, '{}');
end;
$$;

-- Add a category to the shop and return its name. Names are unique across all shops, so one that
-- already exists is used as it is, however it was typed.
create or replace function public.create_category(p_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.inventory_business_id();
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_saved text;
begin
  if v_business_id is null then
    raise exception 'Sign in with a business account to add a category'
      using errcode = '42501', detail = 'NOT_A_BUSINESS';
  end if;
  if length(v_name) not between 2 and 50 then
    raise exception 'A category name needs 2 to 50 letters' using detail = 'INVALID_CATEGORY';
  end if;

  insert into public.categories (business_id, name, slug, is_active)
  select
    v_business_id,
    v_name,
    btrim(regexp_replace(lower(v_name), '[^a-z0-9]+', '-', 'g'), '-') || '-' || left(md5(v_name), 6),
    true
  where not exists (
    select 1 from public.categories where lower(categories.name) = lower(v_name)
  )
  on conflict (name) do nothing;

  select categories.name into v_saved
  from public.categories
  where lower(categories.name) = lower(v_name)
  order by (categories.business_id is not distinct from v_business_id) desc
  limit 1;
  return v_saved;
end;
$$;

revoke execute on function public.delete_products(uuid[]) from public, anon;
revoke execute on function public.create_category(text) from public, anon;
grant execute on function public.delete_products(uuid[]) to authenticated;
grant execute on function public.create_category(text) to authenticated;

-- These let any signed-in person, customers included, add or rename every shop's categories.
-- Shops can still change their own.
drop policy if exists "Authenticated users can insert categories" on public.categories;
drop policy if exists "Authenticated users can update categories" on public.categories;

notify pgrst, 'reload schema';
