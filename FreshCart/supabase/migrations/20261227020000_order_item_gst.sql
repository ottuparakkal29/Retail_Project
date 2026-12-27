-- GST on online orders: each item keeps the rate and HSN code its product had when it was ordered.
-- Needs 20261227010000_hsn_gst_and_packs.sql. Safe to run more than once.
begin;

-- Empty for older orders, and for products whose GST was not set.
alter table public.order_items
  add column if not exists gst_rate numeric(5, 2),
  add column if not exists hsn_code text;

create or replace function public.add_gst_to_order_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Cleared first, so only the tax list can decide the rate.
  new.gst_rate := null;
  new.hsn_code := null;
  select hsn_master.gst_rate, hsn_master.hsn_code
  into new.gst_rate, new.hsn_code
  from public.products
  join public.hsn_master on hsn_master.hsn_code = products.hsn_code
  where products.id = new.product_id;
  return new;
end;
$$;
revoke execute on function public.add_gst_to_order_item() from public, anon, authenticated;

drop trigger if exists order_items_add_gst on public.order_items;
create trigger order_items_add_gst
  before insert on public.order_items
  for each row
  execute function public.add_gst_to_order_item();

commit;

notify pgrst, 'reload schema';
