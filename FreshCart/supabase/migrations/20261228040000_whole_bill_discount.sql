-- Counter billing: one discount for the whole bill, in rupees or percent.
-- Needs 20261227040000_counter_billing.sql. Safe to run more than once.
-- A bill has either this discount or discounts on its items (from a page opened before the
-- update), never both: setting one clears the other.
begin;

alter table public.open_bills
  add column if not exists discount numeric(10, 2) not null default 0,
  -- Stays as the shop last chose it, for the next bill.
  add column if not exists discount_is_percent boolean not null default true;
alter table public.open_bills drop constraint if exists open_bills_discount_check;
alter table public.open_bills add constraint open_bills_discount_check
  check (discount >= 0 and (discount <= 100 or not discount_is_percent));

-- Both empty when the bill had no discount of its own. The items already have their share of
-- bill_discount in their own discount.
alter table public.sales
  add column if not exists bill_discount numeric(12, 2),
  -- Empty when the discount was given in rupees.
  add column if not exists bill_discount_percent numeric(5, 2);

-- A bill that becomes empty loses its discount, so the next customer does not get it.
create or replace function public.reset_bill_discount()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.open_bills
  set discount = 0
  where open_bills.business_id = new.business_id
    and open_bills.discount > 0
    and not exists (
      select 1 from public.bill_items
      where bill_items.business_id = new.business_id and bill_items.quantity > 0
    );
  return null;
end;
$$;
drop trigger if exists bill_items_reset_bill_discount on public.bill_items;
create trigger bill_items_reset_bill_discount
  after update of quantity on public.bill_items
  for each row
  when (new.quantity = 0 and old.quantity > 0)
  execute function public.reset_bill_discount();

create or replace function public.set_bill_discount(p_discount numeric, p_is_percent boolean)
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
  if not exists (
    select 1 from public.bill_items
    where bill_items.business_id = v_business_id and bill_items.quantity > 0
  ) then
    raise exception 'Add an item before the discount' using detail = 'NOT_FOUND';
  end if;
  update public.bill_items
  set discount = 0, discount_is_percent = false
  where bill_items.business_id = v_business_id and bill_items.discount > 0;
  insert into public.open_bills (business_id, discount, discount_is_percent)
  values (v_business_id, p_discount, p_is_percent)
  on conflict (business_id) do update
  set discount = excluded.discount, discount_is_percent = excluded.discount_is_percent;
end;
$$;

-- As before, and clears the bill's own discount.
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
  update public.open_bills
  set discount = 0
  where open_bills.business_id = v_business_id and open_bills.discount > 0;
end;
$$;

-- As before, with the bill's discount.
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
    'phone_connected', false,
    'discount', 0,
    'discount_is_percent', true
  ) || coalesce((
    select jsonb_build_object(
      'is_started', open_bills.is_started,
      'customer_name', open_bills.customer_name,
      'customer_phone', open_bills.customer_phone,
      'phone_connected', coalesce(open_bills.phone_seen_at > now() - interval '12 seconds', false),
      'discount', open_bills.discount,
      'discount_is_percent', open_bills.discount_is_percent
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

-- The open bill's items. amount is after the item's own discount.
create or replace function public.open_bill_lines(p_business_id uuid)
returns table (
  variant_id uuid, name text, label text, price numeric, quantity integer,
  added_at timestamptz, discount numeric, amount numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    bill_items.variant_id,
    products.name::text,
    product_variants.label::text,
    product_variants.price_rupees::numeric,
    bill_items.quantity,
    bill_items.added_at,
    item.discount,
    product_variants.price_rupees * bill_items.quantity - item.discount
  from public.bill_items
  join public.product_variants on product_variants.id = bill_items.variant_id
  join public.products on products.id = product_variants.product_id
  cross join lateral (
    select public.bill_item_discount(
      product_variants.price_rupees * bill_items.quantity,
      bill_items.discount,
      bill_items.discount_is_percent
    ) as discount
  ) as item
  where bill_items.business_id = p_business_id
    and bill_items.quantity > 0
    and product_variants.is_active;
$$;

-- As before, with the bill's discount.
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
  v_amount numeric;
  v_discount numeric;
  v_percent numeric;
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

  select coalesce(sum(line.amount), 0) into v_amount
  from public.open_bill_lines(v_business_id) as line;

  select
    public.bill_item_discount(v_amount, open_bills.discount, open_bills.discount_is_percent),
    case when open_bills.discount_is_percent then open_bills.discount end
  into v_discount, v_percent
  from public.open_bills
  where open_bills.business_id = v_business_id and open_bills.discount > 0;
  v_discount := coalesce(v_discount, 0);

  -- Each item takes its share of the bill's discount, because GST is due on what is really paid.
  -- Rounding the running total keeps the shares adding up to the discount.
  select
    jsonb_object_agg(line.variant_id::text, line.quantity),
    jsonb_agg(
      jsonb_build_object(
        'variant_id', line.variant_id,
        'name', line.name,
        'label', line.label,
        'price', line.price,
        'quantity', line.quantity,
        'discount', line.discount + case when v_amount > 0 then
          round(v_discount * line.running / v_amount, 2)
            - round(v_discount * (line.running - line.amount) / v_amount, 2)
          else 0 end
      )
      order by line.added_at, line.variant_id
    ),
    sum(line.quantity)
  into v_current, v_items, v_units
  from (
    select lines.*, sum(lines.amount) over (order by lines.added_at, lines.variant_id) as running
    from public.open_bill_lines(v_business_id) as lines
  ) as line;
  v_exact := v_amount - v_discount;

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
    round_off, payment_method, cash_received, bill_discount, bill_discount_percent
  )
  select v_business_id, customer.customer_name, customer.customer_phone, v_items, v_units, v_total,
    v_total - v_exact, p_payment_method, case when p_payment_method = 'cash' then p_cash_received end,
    nullif(v_discount, 0), case when v_discount > 0 then v_percent end
  from (select 1) as one_row
  left join public.open_bills as customer on customer.business_id = v_business_id
  returning * into v_sale;

  perform public.clear_bill();
  return jsonb_build_object('changes', v_changes, 'sale', to_jsonb(v_sale) - 'business_id');
end;
$$;

revoke execute on function public.reset_bill_discount() from public, anon, authenticated;
revoke execute on function public.open_bill_lines(uuid) from public, anon, authenticated;
revoke execute on function public.set_bill_discount(numeric, boolean) from public, anon;
grant execute on function public.set_bill_discount(numeric, boolean) to authenticated;

commit;

notify pgrst, 'reload schema';
