-- Billing: how the customer paid. Needs 20261226050000_bill_customer.sql.
-- Safe to run more than once, and before the new version of the website is live.
begin;

-- Empty for bills from before this, where it was not recorded.
alter table public.sales add column if not exists payment_method text;
alter table public.sales drop constraint if exists sales_payment_method_check;
alter table public.sales add constraint sales_payment_method_check
  check (payment_method in ('cash', 'upi', 'card'));

-- Replaced by the version below. Both together would make a call without a payment ambiguous.
drop function if exists public.complete_bill(jsonb);

-- As before, and saves how the customer paid. The payment is optional only so that a page opened
-- before the update can still finish its bill.
create or replace function public.complete_bill(
  p_items jsonb,
  p_payment_method text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.lock_own_bill();
  v_shown jsonb;
  v_current jsonb;
  v_items jsonb;
  v_units integer;
  v_total numeric;
  v_result jsonb;
begin
  if p_payment_method not in ('cash', 'upi', 'card') then
    raise exception 'Choose cash, UPI or card' using detail = 'INVALID_PAYMENT_METHOD';
  end if;

  select jsonb_object_agg(item ->> 'variant_id', (item ->> 'quantity')::integer) into v_shown
  from jsonb_array_elements(p_items) as item;

  select
    jsonb_object_agg(bill_items.variant_id::text, bill_items.quantity),
    jsonb_agg(
      jsonb_build_object(
        'variant_id', bill_items.variant_id,
        'name', products.name,
        'label', product_variants.label,
        'price', product_variants.price_rupees,
        'quantity', bill_items.quantity
      )
      order by bill_items.added_at, bill_items.variant_id
    ),
    sum(bill_items.quantity),
    sum(bill_items.quantity * product_variants.price_rupees)
  into v_current, v_items, v_units, v_total
  from public.bill_items
  join public.product_variants on product_variants.id = bill_items.variant_id
  join public.products on products.id = product_variants.product_id
  where bill_items.business_id = v_business_id
    and bill_items.quantity > 0
    and product_variants.is_active;

  if v_shown is distinct from v_current then
    raise exception 'The bill was changed on another device. Check it and try again.'
      using detail = 'BILL_CHANGED';
  end if;

  v_result := public.complete_sale(p_items);

  insert into public.sales (
    business_id, customer_name, customer_phone, items, unit_count, total_rupees,
    payment_method
  )
  select v_business_id, customer.customer_name, customer.customer_phone, v_items, v_units, v_total,
    p_payment_method
  from (select 1) as one_row
  left join public.open_bills as customer on customer.business_id = v_business_id;

  perform public.clear_bill();
  return v_result;
end;
$$;

revoke execute on function public.complete_bill(jsonb, text) from public, anon;
grant execute on function public.complete_bill(jsonb, text) to authenticated;

commit;

notify pgrst, 'reload schema';
