-- Home page: products that customers can see, with their pack sizes, prices and stock.
-- Read-only. Only active products from approved shops, and only customer-facing columns:
-- barcodes, SKUs, alert levels and shop contact details are left out. Safe to run more than once.
create or replace function public.get_storefront_products()
returns table (
  id uuid,
  name text,
  description text,
  category text,
  image_path text,
  shop_id uuid,
  shop_name text,
  shop_district text,
  created_at timestamptz,
  variants jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    products.id,
    products.name,
    products.description,
    categories.name,
    products.image_path,
    business_profiles.id,
    business_profiles.business_name,
    business_profiles.district,
    products.created_at,
    packs.variants
  from public.products
  join public.business_profiles on business_profiles.id = products.business_id
  left join public.categories on categories.id = products.category_id
  join lateral (
    select jsonb_agg(
      jsonb_build_object(
        'id', product_variants.id,
        'label', product_variants.label,
        'weight_value', product_variants.weight_value,
        'weight_unit', product_variants.weight_unit,
        'price', product_variants.price_rupees,
        'stock', product_variants.stock_quantity
      )
      order by product_variants.price_rupees, product_variants.id
    ) as variants
    from public.product_variants
    where product_variants.product_id = products.id
      and product_variants.is_active
  ) as packs on packs.variants is not null
  where products.is_active
    and business_profiles.approval_status = 'approved'
  order by products.created_at desc, products.id;
$$;

revoke execute on function public.get_storefront_products() from public;
grant execute on function public.get_storefront_products() to anon, authenticated;

notify pgrst, 'reload schema';
