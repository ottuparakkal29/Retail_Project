-- Buying price of each pack, and a copy of it on everything sold, to work out the profit.
-- Needs 20261227040000_counter_billing.sql. Safe to run more than once.
begin;

-- What the shop pays for one, GST included; empty when it is not known. Only the shop itself can
-- read product_variants, so customers never see it.
alter table public.product_variants add column if not exists cost_rupees numeric(12, 2);
alter table public.product_variants drop constraint if exists product_variants_cost_check;
alter table public.product_variants add constraint product_variants_cost_check
  check (cost_rupees > 0 and cost_rupees <= 999999);

-- Empty or 0 removes it.
create or replace function public.set_variant_cost(p_variant_id uuid, p_cost numeric)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_variant public.product_variants;
begin
  if p_cost < 0 or p_cost > 999999 then
    raise exception 'The buying price must be between 0 and 999999' using detail = 'INVALID_PRICE';
  end if;
  update public.product_variants
  set cost_rupees = nullif(round(p_cost, 2), 0), updated_at = now()
  where product_variants.id = p_variant_id
    and product_variants.business_id = public.inventory_business_id()
  returning product_variants.* into v_variant;
  if not found then
    raise exception 'This item was not found in your shop' using detail = 'NOT_FOUND';
  end if;
  return to_jsonb(v_variant);
end;
$$;

-- As before, and saves the buying prices.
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
    cost_rupees = round((item ->> 'cost_rupees')::numeric, 2)
  from jsonb_array_elements(p_variants) as item
  where product_variants.product_id = v_product_id
    and product_variants.barcode_value = btrim(item ->> 'barcode_value');

  perform public.set_product_gst(
    v_product_id, p_product ->> 'hsn_code', (p_product ->> 'is_tax_inclusive')::boolean
  );
  return v_product_id;
end;
$$;

-- As before, and shop bills keep the buying price of the day. Only the shop can read its bills.
create or replace function public.add_gst_to_sale()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select jsonb_agg(
    line.item
      || jsonb_build_object(
        'gst_rate', hsn_master.gst_rate,
        'hsn_code', products.hsn_code,
        'cost', product_variants.cost_rupees
      )
    order by line.position
  )
  into new.items
  from jsonb_array_elements(new.items) with ordinality as line (item, position)
  left join public.product_variants on product_variants.id = (line.item ->> 'variant_id')::uuid
  left join public.products on products.id = product_variants.product_id
  left join public.hsn_master on hsn_master.hsn_code = products.hsn_code;
  new.items := coalesce(new.items, '[]'::jsonb);
  return new;
end;
$$;

-- Online orders can be read by the customer and the delivery person, so what their items cost is
-- kept apart, where only the shop can read it.
create table if not exists public.order_item_costs (
  order_item_id uuid primary key references public.order_items (id) on delete cascade,
  business_id uuid not null references public.business_profiles (id) on delete cascade,
  cost_rupees numeric(12, 2) not null
);
create index if not exists order_item_costs_business_idx
  on public.order_item_costs (business_id);
alter table public.order_item_costs enable row level security;
revoke all on public.order_item_costs from anon, authenticated;
grant select on public.order_item_costs to authenticated;
drop policy if exists "Businesses can read their own order costs" on public.order_item_costs;
create policy "Businesses can read their own order costs"
  on public.order_item_costs
  for select
  to authenticated
  using (business_id = (select public.inventory_business_id()));

create or replace function public.add_order_item_cost()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.order_item_costs (order_item_id, business_id, cost_rupees)
  select new.id, product_variants.business_id, product_variants.cost_rupees
  from public.product_variants
  where product_variants.id = new.variant_id
    and product_variants.cost_rupees is not null;
  return null;
end;
$$;
drop trigger if exists order_items_add_cost on public.order_items;
create trigger order_items_add_cost
  after insert on public.order_items
  for each row
  execute function public.add_order_item_cost();

revoke execute on function public.add_order_item_cost() from public, anon, authenticated;
revoke execute on function public.set_variant_cost(uuid, numeric) from public, anon;
grant execute on function public.set_variant_cost(uuid, numeric) to authenticated;

commit;

notify pgrst, 'reload schema';
