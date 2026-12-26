-- Billing: take every item on a bill out of stock in one step. If any item is short, nothing is
-- sold. Needs 20261226000000_inventory_dashboard.sql. Safe to run more than once.
create or replace function public.complete_sale(p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item record;
  v_results jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'The bill is empty' using detail = 'EMPTY_BILL';
  end if;

  -- Always the same order, so two bills with the same items cannot block each other.
  for v_item in
    select (item ->> 'variant_id')::uuid as variant_id, (item ->> 'quantity')::numeric as quantity
    from jsonb_array_elements(p_items) as item
    order by 1
  loop
    if v_item.quantity is null or v_item.quantity <= 0 then
      raise exception 'Quantities must be greater than zero' using detail = 'INVALID_QUANTITY';
    end if;
    -- Also checks that the item belongs to the signed-in shop and has enough stock.
    v_results := v_results || jsonb_build_array(
      public.adjust_variant_stock(v_item.variant_id, -v_item.quantity, 'SALE')
    );
  end loop;

  return v_results;
end;
$$;

revoke execute on function public.complete_sale(jsonb) from public, anon;
grant execute on function public.complete_sale(jsonb) to authenticated;

notify pgrst, 'reload schema';
