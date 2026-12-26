-- Inventory dashboard: weight variants, barcodes, stock history.
--
-- Adds product_variants and inventory_transactions next to the existing products table and
-- copies every current product into one default variant. Safe to run more than once.
--
-- products.price and products.stock_quantity stay in use by the cart and orders. From now on
-- they are calculated from the variants (lowest price, total stock), so change stock through
-- adjust_variant_stock, not directly on products.

create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.business_profiles (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  sku text not null,
  label text not null,
  weight_value numeric(12, 3) not null default 1 check (weight_value > 0),
  weight_unit text not null default 'unit'
    check (weight_unit in ('g', 'kg', 'lb', 'oz', 'ml', 'l', 'unit')),
  price_rupees numeric(12, 2) not null check (price_rupees >= 0),
  stock_quantity numeric(12, 3) not null default 0 check (stock_quantity >= 0),
  low_stock_threshold numeric(12, 3) not null default 5 check (low_stock_threshold >= 0),
  barcode_value text not null check (btrim(barcode_value) <> ''),
  barcode_format text not null default 'EAN13' check (barcode_format in ('EAN13', 'CODE128')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One barcode can only mean one item inside a shop.
create unique index if not exists product_variants_business_barcode_key
  on public.product_variants (business_id, upper(btrim(barcode_value)));
create index if not exists product_variants_product_id_idx
  on public.product_variants (product_id);

-- Names are copied in so the history stays readable after a product is renamed or deleted.
create table if not exists public.inventory_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.business_profiles (id) on delete cascade,
  variant_id uuid references public.product_variants (id) on delete set null,
  product_name text not null,
  variant_label text not null,
  change_amount numeric(12, 3) not null check (change_amount <> 0),
  reason text not null
    check (reason in ('SALE', 'RESTOCK', 'ADJUSTMENT', 'RETURN', 'DAMAGE')),
  previous_stock numeric(12, 3) not null,
  new_stock numeric(12, 3) not null,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists inventory_transactions_business_created_idx
  on public.inventory_transactions (business_id, created_at desc);
create index if not exists inventory_transactions_variant_id_idx
  on public.inventory_transactions (variant_id);

-- The shop that belongs to the signed-in user, or null.
create or replace function public.inventory_business_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select business_profiles.id
  from public.profiles
  join public.business_profiles on business_profiles.user_id = profiles.id
  where profiles.auth_user_id = auth.uid()
    and profiles.role = 'business'
  limit 1;
$$;

revoke execute on function public.inventory_business_id() from public, anon;
grant execute on function public.inventory_business_id() to authenticated;

-- A shop can only read its own rows. Nobody writes to these tables directly: every change goes
-- through the functions below, so the stock and its history always match.
alter table public.product_variants enable row level security;
alter table public.inventory_transactions enable row level security;

revoke all on public.product_variants from anon, authenticated;
revoke all on public.inventory_transactions from anon, authenticated;
grant select on public.product_variants to authenticated;
grant select on public.inventory_transactions to authenticated;

drop policy if exists "Businesses can read their own variants" on public.product_variants;
create policy "Businesses can read their own variants"
  on public.product_variants
  for select
  to authenticated
  using (business_id = (select public.inventory_business_id()));

drop policy if exists "Businesses can read their own stock history" on public.inventory_transactions;
create policy "Businesses can read their own stock history"
  on public.inventory_transactions
  for select
  to authenticated
  using (business_id = (select public.inventory_business_id()));

-- Copy existing products: each one without variants gets a single variant with the same price
-- and stock, plus a Code 128 barcode made from its id.
insert into public.product_variants (
  business_id, product_id, sku, label, weight_value, weight_unit, price_rupees,
  stock_quantity, barcode_value, barcode_format, is_active
)
select
  products.business_id,
  products.id,
  coalesce(
    nullif(btrim(products.sku), ''),
    'FC-' || upper(left(replace(products.id::text, '-', ''), 12))
  ),
  '1 ' || coalesce(nullif(btrim(products.unit), ''), 'unit'),
  1,
  case
    when lower(btrim(products.unit)) in ('g', 'kg', 'lb', 'oz', 'ml', 'l')
      then lower(btrim(products.unit))
    else 'unit'
  end,
  greatest(coalesce(products.price, 0), 0),
  greatest(coalesce(products.stock_quantity, 0), 0),
  'FC-' || upper(left(replace(products.id::text, '-', ''), 12)),
  'CODE128',
  coalesce(products.is_active, true)
from public.products
where products.business_id is not null
  and not exists (
    select 1
    from public.product_variants
    where product_variants.product_id = products.id
  );

-- Keep products.price and products.stock_quantity in step with the variants.
create or replace function public.sync_product_from_variants()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product_id uuid := case when tg_op = 'DELETE' then old.product_id else new.product_id end;
begin
  -- Lock first, so two sales of different variants cannot both save an old total.
  perform 1 from public.products where products.id = v_product_id for update;

  update public.products
  set
    stock_quantity = totals.stock,
    price = coalesce(totals.price, products.price),
    updated_at = now()
  from (
    select
      coalesce(sum(product_variants.stock_quantity), 0) as stock,
      min(product_variants.price_rupees) as price
    from public.product_variants
    where product_variants.product_id = v_product_id
      and product_variants.is_active
  ) as totals
  where products.id = v_product_id;

  return null;
end;
$$;

revoke execute on function public.sync_product_from_variants()
  from public, anon, authenticated;

drop trigger if exists product_variants_sync_product on public.product_variants;
create trigger product_variants_sync_product
  after insert or delete or update of price_rupees, stock_quantity, is_active
  on public.product_variants
  for each row execute function public.sync_product_from_variants();

-- Add or remove stock and record it, in one step. The row lock means two counters selling the
-- last item cannot both succeed.
create or replace function public.adjust_variant_stock(
  p_variant_id uuid,
  p_delta numeric,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.inventory_business_id();
  v_variant public.product_variants;
  v_transaction public.inventory_transactions;
  v_previous numeric;
  v_product_name text;
begin
  if v_business_id is null then
    raise exception 'Sign in with a business account to change stock'
      using errcode = '42501', detail = 'NOT_A_BUSINESS';
  end if;
  if p_delta is null or p_delta = 0 then
    raise exception 'The stock change cannot be zero' using detail = 'INVALID_QUANTITY';
  end if;

  select * into v_variant
  from public.product_variants
  where product_variants.id = p_variant_id
    and product_variants.business_id = v_business_id
  for update;

  if not found then
    raise exception 'This item was not found in your shop' using detail = 'NOT_FOUND';
  end if;

  v_previous := v_variant.stock_quantity;
  if v_previous + p_delta < 0 then
    raise exception 'Only % left in stock', trim_scale(v_previous)
      using detail = 'INSUFFICIENT_STOCK';
  end if;

  update public.product_variants
  set stock_quantity = v_previous + p_delta, updated_at = now()
  where product_variants.id = p_variant_id
  returning * into v_variant;

  select products.name into v_product_name
  from public.products
  where products.id = v_variant.product_id;

  insert into public.inventory_transactions (
    business_id, variant_id, product_name, variant_label,
    change_amount, reason, previous_stock, new_stock
  )
  values (
    v_business_id, v_variant.id, v_product_name, v_variant.label,
    p_delta, p_reason, v_previous, v_variant.stock_quantity
  )
  returning * into v_transaction;

  return jsonb_build_object(
    'variant', to_jsonb(v_variant),
    'transaction', to_jsonb(v_transaction)
  );
end;
$$;

revoke execute on function public.adjust_variant_stock(uuid, numeric, text) from public, anon;
grant execute on function public.adjust_variant_stock(uuid, numeric, text) to authenticated;

-- Save a product with all its variants. If any part fails, nothing is saved.
create or replace function public.create_product_with_variants(
  p_product jsonb,
  p_variants jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.inventory_business_id();
  v_name text := nullif(btrim(p_product ->> 'name'), '');
  v_category text := nullif(btrim(p_product ->> 'category'), '');
  v_category_id uuid;
  v_product_id uuid;
begin
  if v_business_id is null then
    raise exception 'Sign in with a business account to add products'
      using errcode = '42501', detail = 'NOT_A_BUSINESS';
  end if;
  if v_name is null or v_category is null then
    raise exception 'A product name and category are required' using detail = 'INVALID_PRODUCT';
  end if;
  if jsonb_typeof(p_variants) is distinct from 'array' or jsonb_array_length(p_variants) = 0 then
    raise exception 'Add at least one variant' using detail = 'INVALID_PRODUCT';
  end if;

  -- Category names are unique across all shops, so a missing one is created as shared
  -- (no business_id) and an existing one is reused, preferring the shop's own.
  insert into public.categories (name, slug, is_active)
  select
    v_category,
    btrim(regexp_replace(lower(v_category), '[^a-z0-9]+', '-', 'g'), '-')
      || '-' || left(md5(v_category), 6),
    true
  where not exists (
    select 1 from public.categories where lower(categories.name) = lower(v_category)
  )
  on conflict (name) do nothing;

  select categories.id into v_category_id
  from public.categories
  where lower(categories.name) = lower(v_category)
  order by
    categories.is_active desc,
    (categories.business_id is not distinct from v_business_id) desc,
    (categories.business_id is null) desc
  limit 1;

  insert into public.products (
    business_id, category_id, name, description, price, unit, stock_quantity, is_active
  )
  values (
    v_business_id,
    v_category_id,
    v_name,
    nullif(btrim(p_product ->> 'description'), ''),
    (select min((item ->> 'price_rupees')::numeric) from jsonb_array_elements(p_variants) as item),
    coalesce(nullif(btrim(p_product ->> 'base_unit'), ''), 'unit'),
    0,
    true
  )
  returning id into v_product_id;

  insert into public.product_variants (
    business_id, product_id, sku, label, weight_value, weight_unit, price_rupees,
    stock_quantity, low_stock_threshold, barcode_value, barcode_format
  )
  select
    v_business_id,
    v_product_id,
    btrim(item ->> 'sku'),
    btrim(item ->> 'label'),
    (item ->> 'weight_value')::numeric,
    item ->> 'weight_unit',
    (item ->> 'price_rupees')::numeric,
    (item ->> 'stock_quantity')::numeric,
    (item ->> 'low_stock_threshold')::numeric,
    btrim(item ->> 'barcode_value'),
    item ->> 'barcode_format'
  from jsonb_array_elements(p_variants) as item;

  insert into public.inventory_transactions (
    business_id, variant_id, product_name, variant_label,
    change_amount, reason, previous_stock, new_stock
  )
  select
    v_business_id, product_variants.id, v_name, product_variants.label,
    product_variants.stock_quantity, 'RESTOCK', 0, product_variants.stock_quantity
  from public.product_variants
  where product_variants.product_id = v_product_id
    and product_variants.stock_quantity > 0;

  return v_product_id;
end;
$$;

revoke execute on function public.create_product_with_variants(jsonb, jsonb) from public, anon;
grant execute on function public.create_product_with_variants(jsonb, jsonb) to authenticated;

-- Live updates between counters.
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'product_variants'
  ) then
    alter publication supabase_realtime add table public.product_variants;
  end if;
end;
$$;

notify pgrst, 'reload schema';
