-- A product that a shop bought from another shop shows that shop's photo until it has its own.
-- Needs 20261229010000_repacking.sql. Safe to run more than once. Changes no table or access rule.
begin;

create index if not exists product_variants_barcode_idx on public.product_variants (barcode_value);

-- Gives products of one shop without a photo the photo of the same item in another shop: the one it
-- was bought as, or else one with the same barcode in an approved shop, the maker's first. Only the
-- place of the photo is copied, and delete_products keeps a photo that another product still uses.
-- Without p_product_ids it looks at all products of the shop. Returns how many got a photo.
create or replace function public.copy_product_images(
  p_business_id uuid,
  p_product_ids uuid[] default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.products
  set image_path = found.image_path
  from (
    select distinct on (own.product_id) own.product_id, source.image_path
    from public.products as mine
    join public.product_variants as own on own.product_id = mine.id and own.is_active
    cross join lateral (
      select packs.product_id, true as is_bought
      from public.purchase_item_links as links
      join public.product_variants as packs on packs.id = links.seller_variant_id
      where links.business_id = p_business_id and links.variant_id = own.id
      union all
      -- Short codes that a shop made up itself can mean something else in another shop.
      select packs.product_id, false
      from public.product_variants as packs
      where packs.barcode_value in (own.barcode_value, own.carton_barcode)
        and public.is_gtin(packs.barcode_value)
        and packs.is_active
    ) as same_item
    join public.products as source on source.id = same_item.product_id
    join public.business_profiles as shops on shops.id = source.business_id
    where mine.business_id = p_business_id
      and nullif(mine.image_path, '') is null
      and (p_product_ids is null or mine.id = any (p_product_ids))
      and source.business_id <> p_business_id
      and nullif(source.image_path, '') is not null
      and (same_item.is_bought or shops.approval_status = 'approved' and source.is_active)
    order by
      own.product_id,
      same_item.is_bought desc,
      case lower(btrim(shops.business_type))
        when 'manufacturer' then 1 when 'wholesaler' then 2 when 'distributor' then 2 else 3
      end,
      source.created_at,
      source.id
  ) as found
  where products.id = found.product_id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- For the signed-in shop: also finds photos that the other shop added later.
create or replace function public.fill_missing_product_images()
returns integer
language sql
security definer
set search_path = ''
as $$
  select public.copy_product_images(public.inventory_business_id());
$$;

-- A new product gets its photo at once, however it was added.
create or replace function public.create_product_with_gst(p_product jsonb, p_variants jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product_id uuid := public.create_product_with_variants(p_product, p_variants);
begin
  update public.product_variants
  set
    pack_quantity = coalesce((item ->> 'pack_quantity')::integer, product_variants.pack_quantity),
    cost_rupees = round((item ->> 'cost_rupees')::numeric, 2),
    carton_barcode = nullif(btrim(item ->> 'carton_barcode'), ''),
    carton_quantity = (item ->> 'carton_quantity')::integer,
    is_branded = coalesce((item ->> 'is_branded')::boolean, false),
    is_loose = coalesce((item ->> 'is_loose')::boolean, false),
    shelf_life_days = (item ->> 'shelf_life_days')::integer
  from jsonb_array_elements(p_variants) as item
  where product_variants.product_id = v_product_id
    and product_variants.barcode_value = btrim(item ->> 'barcode_value');

  perform public.link_packs(
    (item ->> 'bulk_variant_id')::uuid, array[product_variants.id], true
  )
  from jsonb_array_elements(p_variants) as item
  join public.product_variants
    on product_variants.product_id = v_product_id
    and product_variants.barcode_value = btrim(item ->> 'barcode_value')
  where item ->> 'bulk_variant_id' is not null;

  perform public.set_product_gst(
    v_product_id, p_product ->> 'hsn_code', (p_product ->> 'is_tax_inclusive')::boolean
  );
  perform public.copy_product_images(public.inventory_business_id(), array[v_product_id]);
  return v_product_id;
end;
$$;

-- So does an item that the shop chose itself for one on a scanned bill.
create or replace function public.link_purchase_items(p_links jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.purchase_item_links (business_id, seller_variant_id, variant_id)
  select distinct on ((link ->> 'seller_variant_id')::uuid)
    product_variants.business_id, (link ->> 'seller_variant_id')::uuid, product_variants.id
  from jsonb_array_elements(p_links) as link
  join public.product_variants on product_variants.id = (link ->> 'variant_id')::uuid
  where product_variants.business_id = public.inventory_business_id()
    and link ->> 'seller_variant_id' is not null
  on conflict (business_id, seller_variant_id) do update set variant_id = excluded.variant_id;

  select public.copy_product_images(
    public.inventory_business_id(),
    array(
      select product_variants.product_id
      from jsonb_array_elements(p_links) as link
      join public.product_variants on product_variants.id = (link ->> 'variant_id')::uuid
    )
  );
$$;

revoke execute on function public.copy_product_images(uuid, uuid[]) from public, anon, authenticated;
revoke execute on function public.fill_missing_product_images() from public, anon;
grant execute on function public.fill_missing_product_images() to authenticated;

-- The products that are there already.
select public.copy_product_images(business_profiles.id) from public.business_profiles;

notify pgrst, 'reload schema';
commit;
