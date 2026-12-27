-- Counter billing: bill numbers, discounts on items, how the customer paid, and round-off.
-- Needs 20261227010000_hsn_gst_and_packs.sql. Safe to run more than once.
-- complete_bill stays as it is, so a page opened before the update can still finish its bill.
begin;

-- A discount on one item of the open bill, in rupees or percent.
alter table public.bill_items
  add column if not exists discount numeric(10, 2) not null default 0,
  add column if not exists discount_is_percent boolean not null default false;
alter table public.bill_items drop constraint if exists bill_items_discount_check;
alter table public.bill_items add constraint bill_items_discount_check
  check (discount >= 0 and (discount <= 100 or not discount_is_percent));

-- All empty for bills from before this.
alter table public.sales
  add column if not exists payment_method text,
  -- What the customer handed over; empty when it was not typed in.
  add column if not exists cash_received numeric(12, 2),
  -- Already part of total_rupees.
  add column if not exists round_off numeric(4, 2),
  add column if not exists bill_year integer,
  add column if not exists bill_seq integer;
alter table public.sales
  add column if not exists bill_number text generated always as (
    'INV-' || bill_year || '-' || lpad(bill_seq::text, greatest(4, length(bill_seq::text)), '0')
  ) stored;
alter table public.sales drop constraint if exists sales_payment_method_check;
alter table public.sales add constraint sales_payment_method_check
  check (payment_method in ('cash', 'upi'));
create unique index if not exists sales_bill_number_idx
  on public.sales (business_id, bill_year, bill_seq);

-- An item taken off the bill loses its discount, however it was taken off.
create or replace function public.reset_bill_item_discount()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.quantity = 0 then
    new.discount := 0;
    new.discount_is_percent := false;
  end if;
  return new;
end;
$$;
drop trigger if exists bill_items_reset_discount on public.bill_items;
create trigger bill_items_reset_discount
  before insert or update on public.bill_items
  for each row
  execute function public.reset_bill_item_discount();

create or replace function public.next_bill_seq(p_business_id uuid, p_year integer)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(max(sales.bill_seq), 0) + 1
  from public.sales
  where sales.business_id = p_business_id and sales.bill_year = p_year;
$$;

create or replace function public.current_bill_year()
returns integer
language sql
stable
set search_path = ''
as $$
  select extract(year from now() at time zone 'Asia/Kolkata')::integer;
$$;

-- Numbers follow each other without gaps, and start again at 1 each year. The bill is locked
-- while it is sold, so two devices cannot take the same number.
create or replace function public.add_bill_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.bill_year := public.current_bill_year();
  new.bill_seq := public.next_bill_seq(new.business_id, new.bill_year);
  return new;
end;
$$;
drop trigger if exists sales_add_bill_number on public.sales;
create trigger sales_add_bill_number
  before insert on public.sales
  for each row
  execute function public.add_bill_number();

-- What a discount takes off an amount: never more than the amount. The page works it out the same way.
create or replace function public.bill_item_discount(
  p_amount numeric,
  p_discount numeric,
  p_is_percent boolean
)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
    when p_is_percent then round(p_amount * p_discount / 100, 2)
    else least(p_discount, p_amount)
  end;
$$;

create or replace function public.set_bill_item_discount(
  p_variant_id uuid,
  p_discount numeric,
  p_is_percent boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.lock_own_bill();
begin
  if p_discount is null or p_is_percent is null or p_discount < 0
    or p_discount > 99999999 or (p_is_percent and p_discount > 100) then
    raise exception 'This discount is not possible' using detail = 'INVALID_DISCOUNT';
  end if;
  update public.bill_items
  set discount = p_discount, discount_is_percent = p_is_percent
  where bill_items.business_id = v_business_id
    and bill_items.variant_id = p_variant_id
    and bill_items.quantity > 0;
  if not found then
    raise exception 'This item is no longer on the bill' using detail = 'NOT_FOUND';
  end if;
end;
$$;

-- As before, with each item's discount and the number the bill will get.
create or replace function public.get_bill(p_is_scanner boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.inventory_business_id();
begin
  if v_business_id is null then
    raise exception 'Only business accounts can use billing' using detail = 'NOT_A_BUSINESS';
  end if;

  if p_is_scanner then
    insert into public.open_bills as existing (business_id, phone_seen_at)
    values (v_business_id, now())
    on conflict (business_id) do update
    set phone_seen_at = excluded.phone_seen_at
    -- Each write is sent to every device, which then loads the bill again.
    where existing.phone_seen_at is null
      or existing.phone_seen_at < now() - interval '5 seconds';
  end if;

  return jsonb_build_object(
    'is_started', false,
    'customer_name', null,
    'customer_phone', null,
    'phone_connected', false
  ) || coalesce((
    select jsonb_build_object(
      'is_started', open_bills.is_started,
      'customer_name', open_bills.customer_name,
      'customer_phone', open_bills.customer_phone,
      'phone_connected', coalesce(open_bills.phone_seen_at > now() - interval '12 seconds', false)
    )
    from public.open_bills
    where open_bills.business_id = v_business_id
  ), '{}'::jsonb) || jsonb_build_object(
    'next_bill_number',
    'INV-' || public.current_bill_year() || '-' || (
      select lpad(seq::text, greatest(4, length(seq::text)), '0')
      from public.next_bill_seq(v_business_id, public.current_bill_year()) as seq
    ),
    'items', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'variant_id', bill_items.variant_id,
          'quantity', bill_items.quantity,
          'discount', bill_items.discount,
          'discount_is_percent', bill_items.discount_is_percent
        )
        order by bill_items.added_at, bill_items.variant_id
      )
      from public.bill_items
      where bill_items.business_id = v_business_id
        and bill_items.quantity > 0
    ), '[]'::jsonb)
  );
end;
$$;

-- Sell the bill, save it with its customer and payment, and empty it. p_items and p_total are the
-- bill as the cashier sees it: if anything is different by now, nothing is sold.
create or replace function public.finish_bill(
  p_items jsonb,
  p_total numeric,
  p_payment_method text,
  p_cash_received numeric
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
  v_exact numeric;
  v_total numeric;
  v_changes jsonb;
  v_sale public.sales;
begin
  if p_payment_method is null or p_payment_method not in ('cash', 'upi') then
    raise exception 'Choose cash or UPI' using detail = 'INVALID_PAYMENT_METHOD';
  end if;

  select jsonb_object_agg(item ->> 'variant_id', (item ->> 'quantity')::integer) into v_shown
  from jsonb_array_elements(p_items) as item;

  select
    jsonb_object_agg(line.variant_id::text, line.quantity),
    jsonb_agg(
      jsonb_build_object(
        'variant_id', line.variant_id,
        'name', line.name,
        'label', line.label,
        'price', line.price,
        'quantity', line.quantity,
        'discount', line.discount
      )
      order by line.added_at, line.variant_id
    ),
    sum(line.quantity),
    sum(line.price * line.quantity - line.discount)
  into v_current, v_items, v_units, v_exact
  from (
    select
      bill_items.variant_id,
      products.name,
      product_variants.label,
      product_variants.price_rupees as price,
      bill_items.quantity,
      bill_items.added_at,
      public.bill_item_discount(
        product_variants.price_rupees * bill_items.quantity,
        bill_items.discount,
        bill_items.discount_is_percent
      ) as discount
    from public.bill_items
    join public.product_variants on product_variants.id = bill_items.variant_id
    join public.products on products.id = product_variants.product_id
    where bill_items.business_id = v_business_id
      and bill_items.quantity > 0
      and product_variants.is_active
  ) as line;

  -- To the nearest rupee.
  v_total := round(v_exact);
  if v_shown is distinct from v_current or p_total is distinct from v_total then
    raise exception 'The bill or a price has changed. Check it and try again.'
      using detail = 'BILL_CHANGED';
  end if;
  if p_payment_method = 'cash' and p_cash_received < v_total then
    raise exception 'The cash received is less than the total' using detail = 'CASH_SHORT';
  end if;

  v_changes := public.complete_sale(p_items);

  insert into public.sales (
    business_id, customer_name, customer_phone, items, unit_count, total_rupees,
    round_off, payment_method, cash_received
  )
  select v_business_id, customer.customer_name, customer.customer_phone, v_items, v_units, v_total,
    v_total - v_exact, p_payment_method, case when p_payment_method = 'cash' then p_cash_received end
  from (select 1) as one_row
  left join public.open_bills as customer on customer.business_id = v_business_id
  returning * into v_sale;

  perform public.clear_bill();
  return jsonb_build_object('changes', v_changes, 'sale', to_jsonb(v_sale) - 'business_id');
end;
$$;

-- All the shop's bills added up, by how they were paid.
create or replace function public.get_bill_totals()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'count', count(*),
    'total', coalesce(sum(sales.total_rupees), 0),
    'upi_count', count(*) filter (where sales.payment_method = 'upi'),
    'upi', coalesce(sum(sales.total_rupees) filter (where sales.payment_method = 'upi'), 0),
    'cash_count', count(*) filter (where sales.payment_method = 'cash'),
    'cash', coalesce(sum(sales.total_rupees) filter (where sales.payment_method = 'cash'), 0)
  )
  from public.sales
  where sales.business_id = public.inventory_business_id();
$$;

-- The shop's own details for the top of its receipts.
create or replace function public.get_shop_receipt_details()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'gstin', nullif(btrim(business_profiles.gstin), ''),
    'address', nullif(btrim(business_profiles.address), ''),
    'district', nullif(btrim(business_profiles.district), '')
  )
  from public.business_profiles
  where business_profiles.id = public.inventory_business_id();
$$;

revoke execute on function public.reset_bill_item_discount() from public, anon, authenticated;
revoke execute on function public.next_bill_seq(uuid, integer) from public, anon, authenticated;
revoke execute on function public.current_bill_year() from public, anon, authenticated;
revoke execute on function public.add_bill_number() from public, anon, authenticated;
revoke execute on function public.bill_item_discount(numeric, numeric, boolean) from public, anon, authenticated;
revoke execute on function public.set_bill_item_discount(uuid, numeric, boolean) from public, anon;
revoke execute on function public.finish_bill(jsonb, numeric, text, numeric) from public, anon;
revoke execute on function public.get_bill_totals() from public, anon;
revoke execute on function public.get_shop_receipt_details() from public, anon;
grant execute on function public.set_bill_item_discount(uuid, numeric, boolean) to authenticated;
grant execute on function public.finish_bill(jsonb, numeric, text, numeric) to authenticated;
grant execute on function public.get_bill_totals() to authenticated;
grant execute on function public.get_shop_receipt_details() to authenticated;

commit;

notify pgrst, 'reload schema';
