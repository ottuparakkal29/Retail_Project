-- Inventory page: type a new stock count or price for an item.
-- Needs 20261226000000_inventory_dashboard.sql. Safe to run more than once.

-- Set the stock to a counted number. The change is recorded in the stock history, worked out
-- from the stock at that moment rather than the number that was on the screen.
create or replace function public.set_variant_stock(p_variant_id uuid, p_quantity numeric)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_variant public.product_variants;
begin
  if p_quantity is null or p_quantity < 0 or p_quantity > 99999 then
    raise exception 'Stock must be between 0 and 99999' using detail = 'INVALID_QUANTITY';
  end if;

  select * into v_variant
  from public.product_variants
  where product_variants.id = p_variant_id
    and product_variants.business_id = public.inventory_business_id()
  for update;
  if not found then
    raise exception 'This item was not found in your shop' using detail = 'NOT_FOUND';
  end if;

  if round(p_quantity, 3) = v_variant.stock_quantity then
    return jsonb_build_object('variant', to_jsonb(v_variant), 'transaction', null);
  end if;
  return public.adjust_variant_stock(
    p_variant_id, round(p_quantity, 3) - v_variant.stock_quantity, 'ADJUSTMENT'
  );
end;
$$;

create or replace function public.set_variant_price(p_variant_id uuid, p_price numeric)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_variant public.product_variants;
begin
  if p_price is null or round(p_price, 2) <= 0 or p_price > 999999 then
    raise exception 'The price must be between 0.01 and 999999' using detail = 'INVALID_PRICE';
  end if;

  update public.product_variants
  set price_rupees = round(p_price, 2), updated_at = now()
  where product_variants.id = p_variant_id
    and product_variants.business_id = public.inventory_business_id()
  returning * into v_variant;
  if not found then
    raise exception 'This item was not found in your shop' using detail = 'NOT_FOUND';
  end if;
  return to_jsonb(v_variant);
end;
$$;

revoke execute on function public.set_variant_stock(uuid, numeric) from public, anon;
revoke execute on function public.set_variant_price(uuid, numeric) from public, anon;
grant execute on function public.set_variant_stock(uuid, numeric) to authenticated;
grant execute on function public.set_variant_price(uuid, numeric) to authenticated;

notify pgrst, 'reload schema';
