-- Customer credit: items sold now and paid later, and old balances from the shop's notebook.
-- Needs 20261228070000_refunds.sql. Safe to run more than once. Existing bills do not change.
begin;

-- The part of a bill that was not paid when it was made. 'credit' is a bill with nothing paid.
alter table public.sales add column if not exists credit_rupees numeric(12, 2);
alter table public.sales drop constraint if exists sales_payment_method_check;
alter table public.sales add constraint sales_payment_method_check
  check (payment_method in ('cash', 'upi', 'credit'));
alter table public.sales drop constraint if exists sales_credit_check;
alter table public.sales add constraint sales_credit_check
  check (credit_rupees > 0 and credit_rupees <= total_rupees);

-- The part of a refund that came off what the customer owes, instead of being given back.
alter table public.refunds add column if not exists credit_rupees numeric(12, 2);
alter table public.refunds drop constraint if exists refunds_payment_method_check;
alter table public.refunds add constraint refunds_payment_method_check
  check (payment_method in ('cash', 'upi', 'credit'));

create table if not exists public.credit_customers (
  business_id uuid not null references public.business_profiles (id) on delete cascade,
  -- 10 digits, as on the bills.
  customer_phone text not null check (customer_phone ~ '^[0-9]{10}$'),
  name text not null check (length(btrim(name)) between 1 and 100),
  -- Billing warns above it; it never stops a sale.
  limit_rupees numeric(12, 2) check (limit_rupees between 0 and 99999999),
  created_at timestamptz not null default now(),
  primary key (business_id, customer_phone)
);

-- Bills and old balances add to what a customer owes; payments and refunds take it off.
create table if not exists public.credit_entries (
  -- Made by the page for payments and old balances, so sending one twice saves it once.
  id uuid primary key,
  business_id uuid not null,
  customer_phone text not null,
  kind text not null check (kind in ('bill', 'opening', 'payment', 'refund')),
  amount_rupees numeric(12, 2) not null check (amount_rupees between 0.01 and 99999999),
  -- How a payment was made.
  payment_method text check (payment_method in ('cash', 'upi')),
  sale_id uuid references public.sales (id) on delete cascade,
  refund_id uuid references public.refunds (id) on delete cascade,
  note text check (length(note) <= 200),
  created_at timestamptz not null default now(),
  foreign key (business_id, customer_phone)
    references public.credit_customers (business_id, customer_phone) on delete cascade,
  check ((kind = 'payment') = (payment_method is not null))
);
create index if not exists credit_entries_customer_idx
  on public.credit_entries (business_id, customer_phone, created_at desc);
create index if not exists credit_entries_sale_idx on public.credit_entries (sale_id);
create index if not exists credit_entries_refund_idx on public.credit_entries (refund_id);

-- A shop can only read its own. Everything is written by the functions below.
alter table public.credit_customers enable row level security;
alter table public.credit_entries enable row level security;
revoke all on public.credit_customers from public, anon, authenticated;
revoke all on public.credit_entries from public, anon, authenticated;
grant select on public.credit_entries to authenticated;
drop policy if exists "Businesses can read their own credit" on public.credit_entries;
create policy "Businesses can read their own credit"
  on public.credit_entries for select to authenticated
  using (business_id = (select public.inventory_business_id()));

-- One change at a time for each customer, so that nobody pays more than they owe.
create or replace function public.lock_credit(p_business_id uuid, p_phone text)
returns void
language sql
set search_path = ''
as $$
  select pg_advisory_xact_lock(
    hashtextextended('credit:' || p_business_id::text || ':' || p_phone, 0)
  );
$$;

create or replace function public.credit_owed(p_business_id uuid, p_phone text)
returns numeric
language sql
volatile
security definer
set search_path = ''
as $$
  select coalesce(sum(
    case when credit_entries.kind in ('bill', 'opening') then 1 else -1 end
      * credit_entries.amount_rupees
  ), 0)
  from public.credit_entries
  where credit_entries.business_id = p_business_id and credit_entries.customer_phone = p_phone;
$$;

-- Dropped first, because the new ones have one more value. Calls without it work as before.
drop function if exists public.finish_bill(jsonb, numeric, text, numeric);
drop function if exists public.refund_sale(uuid, uuid, jsonb, numeric, text, boolean, text);

-- As before, with a part or all of it paid later.
create or replace function public.finish_bill(
  p_items jsonb,
  p_total numeric,
  p_payment_method text,
  p_cash_received numeric,
  -- How much of the total is paid later.
  p_credit numeric default null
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
  v_credit numeric := coalesce(p_credit, 0);
  v_name text;
  v_phone text;
begin
  if p_payment_method is null or p_payment_method not in ('cash', 'upi', 'credit') then
    raise exception 'Choose cash, UPI or pay later' using detail = 'INVALID_PAYMENT_METHOD';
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
  -- 'credit' is for a bill of which nothing is paid now.
  if v_credit = 'NaN' or v_credit < 0 or v_credit > v_total or v_credit <> round(v_credit, 2)
    or (p_payment_method = 'credit') <> (v_credit > 0 and v_credit = v_total) then
    raise exception 'Check how much is paid now' using detail = 'INVALID_CREDIT';
  end if;
  if v_credit > 0 then
    select open_bills.customer_name, open_bills.customer_phone into v_name, v_phone
    from public.open_bills where open_bills.business_id = v_business_id;
    if v_name is null or v_phone is null then
      raise exception 'Add the customer’s name and phone number to sell on credit'
        using detail = 'CUSTOMER_NEEDED';
    end if;
  end if;
  if p_payment_method = 'cash' and p_cash_received < v_total - v_credit then
    raise exception 'The cash received is less than the total' using detail = 'CASH_SHORT';
  end if;

  v_changes := public.complete_sale(p_items);

  insert into public.sales (
    business_id, customer_name, customer_phone, items, unit_count, total_rupees,
    round_off, payment_method, cash_received, bill_discount, bill_discount_percent, credit_rupees
  )
  select v_business_id, customer.customer_name, customer.customer_phone, v_items, v_units, v_total,
    v_total - v_exact, p_payment_method, case when p_payment_method = 'cash' then p_cash_received end,
    nullif(v_discount, 0), case when v_discount > 0 then v_percent end, nullif(v_credit, 0)
  from (select 1) as one_row
  left join public.open_bills as customer on customer.business_id = v_business_id
  returning * into v_sale;

  if v_credit > 0 then
    insert into public.credit_customers (business_id, customer_phone, name)
    values (v_business_id, v_phone, v_name)
    on conflict do nothing;
    insert into public.credit_entries (
      id, business_id, customer_phone, kind, amount_rupees, sale_id
    )
    values (gen_random_uuid(), v_business_id, v_phone, 'bill', v_credit, v_sale.id);
  end if;

  perform public.clear_bill();
  return jsonb_build_object('changes', v_changes, 'sale', to_jsonb(v_sale) - 'business_id');
end;
$$;

-- As before, with the part that was not paid yet coming off what the customer owes.
create or replace function public.refund_sale(
  p_request_id uuid,
  p_sale_id uuid,
  p_items jsonb,
  p_amount numeric,
  p_payment_method text,
  p_is_restocked boolean,
  p_reason text,
  -- What the cashier sees coming off the customer's credit.
  p_credit numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.inventory_business_id();
  v_year integer := public.current_bill_year();
  v_sale public.sales;
  v_refund public.refunds;
  v_items jsonb;
  v_units integer;
  v_exact numeric;
  v_is_all boolean;
  v_is_too_many boolean;
  v_money_left numeric;
  v_amount numeric;
  v_line record;
  v_changes jsonb := '[]'::jsonb;
  v_credit numeric := 0;
begin
  if v_business_id is null then
    raise exception 'Only business accounts can give refunds' using detail = 'NOT_A_BUSINESS';
  end if;
  -- One refund at a time, so numbers follow each other and nothing is given back twice.
  perform pg_advisory_xact_lock(hashtextextended('refund:' || v_business_id::text, 0));

  select * into v_refund from public.refunds
  where refunds.business_id = v_business_id and refunds.request_id = p_request_id;
  if found then
    return jsonb_build_object('refund', to_jsonb(v_refund) - 'business_id', 'changes', v_changes);
  end if;

  if p_payment_method is null or p_payment_method not in ('cash', 'upi') then
    raise exception 'Choose cash or UPI' using detail = 'INVALID_PAYMENT_METHOD';
  end if;
  if p_is_restocked is null then
    raise exception 'Choose if the items go back in stock' using detail = 'INVALID_STOCK_CHOICE';
  end if;
  if length(p_reason) > 200 then
    raise exception 'The reason is too long' using detail = 'INVALID_REASON';
  end if;
  select * into v_sale from public.sales
  where sales.id = p_sale_id and sales.business_id = v_business_id;
  if not found then
    raise exception 'This bill was not found' using detail = 'NOT_FOUND';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0
    or exists (
      select 1 from jsonb_array_elements(p_items) as item
      where coalesce((item ->> 'quantity')::numeric, 0) < 1
        or (item ->> 'quantity')::numeric % 1 <> 0
    )
    or (select count(distinct item ->> 'variant_id') from jsonb_array_elements(p_items) as item)
      <> jsonb_array_length(p_items)
    or exists (
      select 1 from jsonb_array_elements(p_items) as item
      where not exists (
        select 1 from jsonb_array_elements(v_sale.items) as sold
        where sold ->> 'variant_id' = item ->> 'variant_id'
      )
    ) then
    raise exception 'Choose what was returned' using detail = 'INVALID_QUANTITY';
  end if;

  -- Rounding the running total keeps several refunds of one item adding up to what was paid. The
  -- page works the amounts out the same way.
  select
    jsonb_agg(
      (line.item - 'discount') || jsonb_build_object(
        'quantity', line.quantity,
        'amount', round(line.paid * (line.returned + line.quantity) / line.sold, 2)
          - round(line.paid * line.returned / line.sold, 2)
      )
      order by line.position
    ) filter (where line.quantity > 0),
    sum(line.quantity),
    coalesce(sum(
      round(line.paid * (line.returned + line.quantity) / line.sold, 2)
        - round(line.paid * line.returned / line.sold, 2)
    ), 0),
    bool_and(line.returned + line.quantity = line.sold),
    bool_or(line.returned + line.quantity > line.sold)
  into v_items, v_units, v_exact, v_is_all, v_is_too_many
  from (
    select
      entry.item,
      entry.position,
      (entry.item ->> 'quantity')::integer as sold,
      (entry.item ->> 'price')::numeric * (entry.item ->> 'quantity')::integer
        - coalesce((entry.item ->> 'discount')::numeric, 0) as paid,
      coalesce((
        select sum((back ->> 'quantity')::integer)
        from public.refunds, jsonb_array_elements(refunds.items) as back
        where refunds.sale_id = v_sale.id
          and back ->> 'variant_id' = entry.item ->> 'variant_id'
      ), 0)::integer as returned,
      coalesce((
        select (chosen ->> 'quantity')::integer
        from jsonb_array_elements(p_items) as chosen
        where chosen ->> 'variant_id' = entry.item ->> 'variant_id'
      ), 0) as quantity
    from jsonb_array_elements(v_sale.items) with ordinality as entry (item, position)
  ) as line;
  if v_is_too_many then
    raise exception 'More items than were sold, or they are already returned'
      using detail = 'ALREADY_RETURNED';
  end if;

  -- To the nearest rupee, as on the bill. The last refund gives back exactly what is left.
  select v_sale.total_rupees - coalesce(sum(refunds.amount_rupees), 0) into v_money_left
  from public.refunds where refunds.sale_id = v_sale.id;
  v_amount := case when v_is_all then v_money_left else least(round(v_exact), v_money_left) end;
  if p_amount is distinct from v_amount then
    raise exception 'This bill has changed. Close it, open it again and check it.'
      using detail = 'BILL_CHANGED';
  end if;

  -- What was never paid is not given back: it first comes off what the customer owes.
  if v_sale.credit_rupees > 0 then
    perform public.lock_credit(v_business_id, v_sale.customer_phone);
    select greatest(0, least(
      v_amount,
      v_sale.credit_rupees - coalesce(sum(refunds.credit_rupees), 0),
      public.credit_owed(v_business_id, v_sale.customer_phone)
    )) into v_credit
    from public.refunds where refunds.sale_id = v_sale.id;
  end if;
  if p_credit is not null and p_credit is distinct from v_credit then
    raise exception 'What this customer owes has changed. Close this, open it again and check it.'
      using detail = 'BILL_CHANGED';
  end if;

  insert into public.refunds (
    business_id, sale_id, request_id, refund_year, refund_seq, items, unit_count, amount_rupees,
    round_off, payment_method, is_restocked, reason, credit_rupees
  )
  select v_business_id, v_sale.id, p_request_id, v_year, coalesce(max(refunds.refund_seq), 0) + 1,
    v_items, v_units, v_amount, v_amount - v_exact,
    case when v_credit > 0 and v_credit = v_amount then 'credit' else p_payment_method end,
    p_is_restocked, nullif(btrim(p_reason), ''), nullif(v_credit, 0)
  from public.refunds
  where refunds.business_id = v_business_id and refunds.refund_year = v_year
  returning * into v_refund;
  if v_credit > 0 then
    insert into public.credit_entries (
      id, business_id, customer_phone, kind, amount_rupees, sale_id, refund_id
    )
    values (
      gen_random_uuid(), v_business_id, v_sale.customer_phone, 'refund', v_credit, v_sale.id,
      v_refund.id
    );
  end if;

  if p_is_restocked then
    -- Always the same order as a sale, so the two cannot block each other.
    for v_line in
      select product_variants.id, (item ->> 'quantity')::integer as quantity
      from jsonb_array_elements(v_items) as item
      -- Items deleted from the shop since then are left out.
      join public.product_variants on product_variants.id = (item ->> 'variant_id')::uuid
      where product_variants.business_id = v_business_id
      order by product_variants.id
    loop
      v_changes := v_changes || jsonb_build_array(
        public.adjust_variant_stock(v_line.id, v_line.quantity, 'RETURN')
      );
    end loop;
  end if;

  return jsonb_build_object('refund', to_jsonb(v_refund) - 'business_id', 'changes', v_changes);
end;
$$;

-- As before, with cash and UPI counting only what was really paid on the bill.
create or replace function public.get_bill_totals()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with bills as (
    select
      sales.total_rupees as total,
      coalesce(sales.credit_rupees, 0) as credit,
      sales.payment_method as method
    from public.sales
    where sales.business_id = public.inventory_business_id()
  ), sold as (
    select
      count(*) as count,
      coalesce(sum(bills.total), 0) as total,
      count(*) filter (where bills.method = 'upi') as upi_count,
      coalesce(sum(bills.total - bills.credit) filter (where bills.method = 'upi'), 0) as upi,
      count(*) filter (where bills.method = 'cash') as cash_count,
      coalesce(sum(bills.total - bills.credit) filter (where bills.method = 'cash'), 0) as cash,
      count(*) filter (where bills.credit > 0) as credit_count,
      count(*) filter (where bills.method = 'credit') as unpaid_count,
      coalesce(sum(bills.credit), 0) as credit
    from bills
  ), backs as (
    select
      refunds.amount_rupees as total,
      coalesce(refunds.credit_rupees, 0) as credit,
      refunds.payment_method as method
    from public.refunds
    where refunds.business_id = public.inventory_business_id()
  ), given as (
    select
      coalesce(sum(backs.total), 0) as total,
      coalesce(sum(backs.total - backs.credit) filter (where backs.method = 'upi'), 0) as upi,
      coalesce(sum(backs.total - backs.credit) filter (where backs.method = 'cash'), 0) as cash,
      coalesce(sum(backs.credit), 0) as credit
    from backs
  )
  select jsonb_build_object(
    'count', sold.count,
    'total', sold.total - given.total,
    'upi_count', sold.upi_count,
    'upi', sold.upi - given.upi,
    'cash_count', sold.cash_count,
    'cash', sold.cash - given.cash,
    'refunded', given.total,
    'credit_count', sold.credit_count,
    'credit', sold.credit - given.credit,
    'unpaid_count', sold.unpaid_count
  )
  from sold, given;
$$;

-- The shop's customers with credit and what each owes now. With a phone number, only that one.
create or replace function public.get_credit_customers(p_phone text default null)
returns table (
  phone text,
  name text,
  limit_rupees numeric,
  owed numeric,
  -- The day of the oldest amount that is not paid yet; payments pay the oldest first.
  owed_since timestamptz,
  last_payment_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with entries as (
    select
      credit_entries.*,
      credit_entries.kind in ('bill', 'opening') as is_debt
    from public.credit_entries
    where credit_entries.business_id = public.inventory_business_id()
      and (p_phone is null or credit_entries.customer_phone = p_phone)
  ), sums as (
    select
      entries.customer_phone,
      sum(case when entries.is_debt then entries.amount_rupees else -entries.amount_rupees end)
        as owed,
      coalesce(sum(entries.amount_rupees) filter (where not entries.is_debt), 0) as paid,
      max(entries.created_at) filter (where entries.kind = 'payment') as last_payment_at
    from entries
    group by entries.customer_phone
  ), debts as (
    select
      entries.customer_phone,
      entries.created_at,
      sum(entries.amount_rupees) over (
        partition by entries.customer_phone order by entries.created_at, entries.id
      ) as running
    from entries
    where entries.is_debt
  )
  select
    credit_customers.customer_phone,
    credit_customers.name,
    credit_customers.limit_rupees,
    coalesce(sums.owed, 0),
    (
      select min(debts.created_at) from debts
      where debts.customer_phone = sums.customer_phone and debts.running > sums.paid
    ),
    sums.last_payment_at
  from public.credit_customers
  left join sums on sums.customer_phone = credit_customers.customer_phone
  where credit_customers.business_id = public.inventory_business_id()
    and case when p_phone is null then sums.customer_phone is not null
      else credit_customers.customer_phone = p_phone end
  order by coalesce(sums.owed, 0) desc, credit_customers.name, credit_customers.customer_phone;
$$;

-- Saves money a customer paid back, or an old balance from before FreshCart. Resolves to what
-- the customer owes after it.
create or replace function public.add_credit_entry(
  p_id uuid,
  p_phone text,
  p_name text,
  p_kind text,
  p_amount numeric,
  p_payment_method text,
  p_note text
)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.inventory_business_id();
  v_owed numeric;
begin
  if v_business_id is null then
    raise exception 'Only business accounts can keep credit' using detail = 'NOT_A_BUSINESS';
  end if;
  if p_kind is null or p_kind not in ('payment', 'opening') then
    raise exception 'Choose a payment or an old balance' using detail = 'INVALID_KIND';
  end if;
  if p_phone is null or p_phone !~ '^[0-9]{10}$' then
    raise exception 'Enter a 10-digit phone number' using detail = 'INVALID_PHONE';
  end if;
  if p_amount is null or p_amount = 'NaN' or p_amount < 0.01 or p_amount > 99999999
    or p_amount <> round(p_amount, 2) then
    raise exception 'Enter the amount' using detail = 'INVALID_AMOUNT';
  end if;
  if p_kind = 'payment' and (p_payment_method is null or p_payment_method not in ('cash', 'upi')) then
    raise exception 'Choose cash or UPI' using detail = 'INVALID_PAYMENT_METHOD';
  end if;
  if length(p_note) > 200 then
    raise exception 'The note is too long' using detail = 'INVALID_NOTE';
  end if;
  perform public.lock_credit(v_business_id, p_phone);
  v_owed := public.credit_owed(v_business_id, p_phone);
  if exists (
    select 1 from public.credit_entries
    where credit_entries.id = p_id and credit_entries.business_id = v_business_id
  ) then
    return v_owed;
  end if;

  if p_kind = 'payment' then
    if p_amount > v_owed then
      raise exception 'This customer owes only ₹%', v_owed using detail = 'TOO_MUCH';
    end if;
  else
    if nullif(btrim(p_name), '') is null or length(btrim(p_name)) > 100 then
      raise exception 'Enter the customer’s name' using detail = 'INVALID_NAME';
    end if;
    insert into public.credit_customers (business_id, customer_phone, name)
    values (v_business_id, p_phone, btrim(p_name))
    on conflict do nothing;
  end if;
  insert into public.credit_entries (
    id, business_id, customer_phone, kind, amount_rupees, payment_method, note
  )
  values (
    p_id, v_business_id, p_phone, p_kind, p_amount,
    case when p_kind = 'payment' then p_payment_method end, nullif(btrim(p_note), '')
  );
  return public.credit_owed(v_business_id, p_phone);
end;
$$;

-- For a payment or an old balance that was typed wrong. Bills and refunds stay.
create or replace function public.delete_credit_entry(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.inventory_business_id();
  v_entry public.credit_entries;
begin
  select * into v_entry from public.credit_entries
  where credit_entries.id = p_id and credit_entries.business_id = v_business_id;
  -- Already deleted.
  if not found then
    return;
  end if;
  if v_entry.kind not in ('payment', 'opening') then
    raise exception 'A bill can only be changed with a refund' using detail = 'INVALID_KIND';
  end if;
  perform public.lock_credit(v_business_id, v_entry.customer_phone);
  if v_entry.kind = 'opening'
    and v_entry.amount_rupees > public.credit_owed(v_business_id, v_entry.customer_phone) then
    raise exception 'Part of this is already paid. Delete that payment first.'
      using detail = 'ALREADY_PAID';
  end if;
  delete from public.credit_entries where credit_entries.id = p_id;
end;
$$;

-- An empty limit means no limit.
create or replace function public.set_credit_limit(p_phone text, p_limit numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_limit = 'NaN' or p_limit < 0 or p_limit > 99999999 then
    raise exception 'Enter the limit in rupees' using detail = 'INVALID_LIMIT';
  end if;
  update public.credit_customers
  set limit_rupees = p_limit
  where credit_customers.business_id = public.inventory_business_id()
    and credit_customers.customer_phone = p_phone;
  if not found then
    raise exception 'This customer was not found' using detail = 'NOT_FOUND';
  end if;
end;
$$;

revoke execute on function public.lock_credit(uuid, text) from public, anon, authenticated;
revoke execute on function public.credit_owed(uuid, text) from public, anon, authenticated;
revoke execute on function public.finish_bill(jsonb, numeric, text, numeric, numeric)
  from public, anon;
grant execute on function public.finish_bill(jsonb, numeric, text, numeric, numeric)
  to authenticated;
revoke execute on function public.refund_sale(uuid, uuid, jsonb, numeric, text, boolean, text, numeric)
  from public, anon;
grant execute on function public.refund_sale(uuid, uuid, jsonb, numeric, text, boolean, text, numeric)
  to authenticated;
revoke execute on function public.get_credit_customers(text)
  from public, anon;
grant execute on function public.get_credit_customers(text)
  to authenticated;
revoke execute on function public.add_credit_entry(uuid, text, text, text, numeric, text, text)
  from public, anon;
grant execute on function public.add_credit_entry(uuid, text, text, text, numeric, text, text)
  to authenticated;
revoke execute on function public.delete_credit_entry(uuid)
  from public, anon;
grant execute on function public.delete_credit_entry(uuid)
  to authenticated;
revoke execute on function public.set_credit_limit(text, numeric)
  from public, anon;
grant execute on function public.set_credit_limit(text, numeric)
  to authenticated;

commit;

notify pgrst, 'reload schema';
