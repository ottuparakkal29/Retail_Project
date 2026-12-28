-- The code on every bill: another FreshCart shop scans it to fill in its purchase.
-- The code is the id of the bill or online order, which nobody can guess.
-- Needs 20261228070000_refunds.sql. Safe to run more than once.
begin;

-- Which of its own items a shop chose for an item on a supplier's bill, for the next bill.
create table if not exists public.purchase_item_links (
  business_id uuid not null references public.business_profiles (id) on delete cascade,
  -- The supplier's pack. It may be deleted later, so this is not a reference.
  seller_variant_id uuid not null,
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  primary key (business_id, seller_variant_id)
);
create index if not exists purchase_item_links_variant_idx on public.purchase_item_links (variant_id);
-- Only the functions below use it.
alter table public.purchase_item_links enable row level security;
revoke all on public.purchase_item_links from anon, authenticated;

-- Everything a shop needs to enter a bill as its purchase: who sold it, and each item with its GST
-- and the price really paid. Never the customer, or what the seller paid for the items.
create or replace function public.read_shared_bill(p_code uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.inventory_business_id();
  v_sale public.sales;
  v_order public.orders;
  v_seller public.business_profiles;
  v_number text;
  v_created_at timestamptz;
  v_total numeric;
  v_lines jsonb;
  v_items jsonb;
  v_name text;
  v_phone text;
  v_gstin text;
begin
  if v_business_id is null then
    raise exception 'Only business accounts can scan bills' using detail = 'NOT_A_BUSINESS';
  end if;

  select * into v_sale from public.sales where sales.id = p_code;
  if found then
    v_number := coalesce(v_sale.bill_number, 'BILL-' || upper(left(v_sale.id::text, 8)));
    v_created_at := v_sale.created_at;
    v_total := v_sale.total_rupees - (
      select coalesce(sum(refunds.amount_rupees), 0) from public.refunds
      where refunds.sale_id = v_sale.id
    );
    -- Without what was returned.
    select jsonb_agg(
      jsonb_build_object(
        'variant_id', sold.item ->> 'variant_id',
        'name', sold.item ->> 'name',
        'label', sold.item ->> 'label',
        'quantity', (sold.item ->> 'quantity')::integer - back.quantity,
        'amount', (sold.item ->> 'price')::numeric * (sold.item ->> 'quantity')::integer
          - coalesce((sold.item ->> 'discount')::numeric, 0) - back.amount,
        'gst_rate', (sold.item ->> 'gst_rate')::numeric,
        'hsn_code', sold.item ->> 'hsn_code'
      )
      order by sold.position
    )
    into v_lines
    from jsonb_array_elements(v_sale.items) with ordinality as sold (item, position)
    cross join lateral (
      select
        coalesce(sum((returned.item ->> 'quantity')::integer), 0) as quantity,
        coalesce(sum((returned.item ->> 'amount')::numeric), 0) as amount
      from public.refunds, jsonb_array_elements(refunds.items) as returned (item)
      where refunds.sale_id = v_sale.id
        and returned.item ->> 'variant_id' = sold.item ->> 'variant_id'
    ) as back
    where (sold.item ->> 'quantity')::integer > back.quantity;
    if v_lines is null then
      raise exception 'Everything on this bill was returned' using detail = 'NOTHING_LEFT';
    end if;
  else
    select * into v_order from public.orders where orders.id = p_code;
    if not found then
      raise exception 'This bill was not found' using detail = 'NOT_FOUND';
    end if;
    if v_order.status in ('rejected', 'cancelled') then
      raise exception 'This order was cancelled' using detail = 'CANCELLED';
    end if;
    if v_order.status = 'pending' then
      raise exception 'The shop has not accepted this order yet' using detail = 'NOT_ACCEPTED';
    end if;
    v_number := v_order.order_number;
    v_created_at := v_order.created_at;
    v_total := v_order.total_amount;
    select jsonb_agg(
      jsonb_build_object(
        'variant_id', order_items.variant_id,
        'name', order_items.product_name,
        'label', order_items.variant_label,
        'quantity', order_items.quantity::integer,
        -- The coupon is shared between the items.
        'amount', order_items.total_price * (1 - v_order.discount_amount
          / nullif(greatest(v_order.subtotal, v_order.discount_amount), 0)),
        'gst_rate', order_items.gst_rate,
        'hsn_code', order_items.hsn_code
      )
      order by order_items.created_at, order_items.id
    )
    into v_lines
    from public.order_items
    where order_items.order_id = v_order.id and order_items.quantity >= 1;
  end if;

  select * into v_seller from public.business_profiles
  where business_profiles.id = coalesce(v_sale.business_id, v_order.business_id);
  if v_seller.id = v_business_id then
    raise exception 'This is your own bill. The shop that bought from you scans it.'
      using detail = 'OWN_BILL';
  end if;
  -- As save_purchase wants them; anything else is left empty.
  v_name := left(btrim(regexp_replace(v_seller.business_name, '\s+', ' ', 'g')), 100);
  v_phone := right(regexp_replace(coalesce(v_seller.contact_phone, ''), '\D', '', 'g'), 10);
  v_gstin := upper(btrim(coalesce(v_seller.gstin, '')));

  select jsonb_agg(
    jsonb_build_object(
      'seller_variant_id', line.item ->> 'variant_id',
      'seller_product_id', products.id,
      -- The shop's own item, when it chose one before.
      'variant_id', links.variant_id,
      'name', line.item ->> 'name',
      'label', coalesce(nullif(line.item ->> 'label', ''), packs.label, 'Pack'),
      'barcode', packs.barcode_value,
      'barcode_format', packs.barcode_format,
      'weight_value', packs.weight_value,
      'weight_unit', packs.weight_unit,
      'pack_quantity', coalesce(packs.pack_quantity, 1),
      'category', categories.name,
      'gst_rate', (line.item ->> 'gst_rate')::numeric,
      'hsn_code', line.item ->> 'hsn_code',
      'quantity', (line.item ->> 'quantity')::integer,
      -- What was paid for one, with GST and after discounts.
      'price', round((line.item ->> 'amount')::numeric / (line.item ->> 'quantity')::integer, 2)
    )
    order by line.position
  )
  into v_items
  from jsonb_array_elements(v_lines) with ordinality as line (item, position)
  left join public.product_variants as packs on packs.id = (line.item ->> 'variant_id')::uuid
  left join public.products on products.id = packs.product_id
  left join public.categories on categories.id = products.category_id
  left join public.purchase_item_links as links
    on links.business_id = v_business_id
    and links.seller_variant_id = (line.item ->> 'variant_id')::uuid;

  return jsonb_build_object(
    'bill_number', v_number,
    'bill_date', (v_created_at at time zone 'Asia/Kolkata')::date,
    'total', v_total,
    'seller_name', v_name,
    'seller_phone', case when v_phone ~ '^[0-9]{10}$' then v_phone end,
    'seller_gstin', case
      when v_gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]{3}$' then v_gstin
    end,
    'is_saved', exists (
      select 1 from public.purchases
      where purchases.business_id = v_business_id
        and lower(purchases.supplier_name) = lower(v_name)
        and upper(purchases.bill_number) = upper(v_number)
        and purchases.cancelled_at is null
    ),
    'items', coalesce(v_items, '[]'::jsonb)
  );
end;
$$;

-- Remembers the shop's own items for a supplier's, as [{seller_variant_id, variant_id}].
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
$$;

-- The shop's details for the bill of an online order: for its customer and the shop itself.
create or replace function public.get_order_bill_details(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'name', business_profiles.business_name,
    'gstin', nullif(btrim(business_profiles.gstin), ''),
    'address', nullif(btrim(business_profiles.address), ''),
    'district', nullif(btrim(business_profiles.district), '')
  )
  from public.orders
  join public.business_profiles on business_profiles.id = orders.business_id
  where orders.id = p_order_id
    and (
      orders.business_id = public.inventory_business_id()
      or exists (
        select 1 from public.profiles
        where profiles.id = orders.customer_id and profiles.auth_user_id = auth.uid()
      )
    );
$$;

revoke execute on function public.read_shared_bill(uuid) from public, anon;
revoke execute on function public.link_purchase_items(jsonb) from public, anon;
revoke execute on function public.get_order_bill_details(uuid) from public, anon;
grant execute on function public.read_shared_bill(uuid) to authenticated;
grant execute on function public.link_purchase_items(jsonb) to authenticated;
grant execute on function public.get_order_bill_details(uuid) to authenticated;

commit;

notify pgrst, 'reload schema';
