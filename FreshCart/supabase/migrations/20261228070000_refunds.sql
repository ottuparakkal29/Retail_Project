-- Refunds of counter bills: all of a bill or some of its items.
-- Needs 20261228050000_buying_price.sql. Safe to run more than once.
-- The bill itself never changes. A refund counts on the day it is given.
begin;

create table if not exists public.refunds (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.business_profiles (id) on delete cascade,
  sale_id uuid not null references public.sales (id) on delete cascade,
  -- Made by the page, so sending the same refund twice gives it once.
  request_id uuid not null,
  refund_year integer not null,
  refund_seq integer not null,
  refund_number text generated always as (
    'CN-' || refund_year || '-' || lpad(refund_seq::text, greatest(4, length(refund_seq::text)), '0')
  ) stored,
  -- Copied from the bill, each with the quantity returned and its amount after discounts.
  items jsonb not null,
  unit_count integer not null,
  amount_rupees numeric(12, 2) not null check (amount_rupees >= 0),
  -- Already part of amount_rupees.
  round_off numeric(6, 2) not null,
  payment_method text not null check (payment_method in ('cash', 'upi')),
  -- False when the items were damaged and did not go back in stock.
  is_restocked boolean not null,
  reason text,
  created_at timestamptz not null default now()
);
create unique index if not exists refunds_request_idx on public.refunds (business_id, request_id);
create unique index if not exists refunds_number_idx
  on public.refunds (business_id, refund_year, refund_seq);
create index if not exists refunds_sale_idx on public.refunds (sale_id);

-- A shop can only read its own refunds. They are only made by the function below.
alter table public.refunds enable row level security;
revoke all on public.refunds from anon, authenticated;
grant select on public.refunds to authenticated;
drop policy if exists "Businesses can read their own refunds" on public.refunds;
create policy "Businesses can read their own refunds"
  on public.refunds for select to authenticated
  using (business_id = (select public.inventory_business_id()));

-- Gives money back for items of one bill. p_items has the variant_id and quantity of each.
-- p_amount is what the cashier sees: if it is different by now, nothing is refunded.
create or replace function public.refund_sale(
  p_request_id uuid,
  p_sale_id uuid,
  p_items jsonb,
  p_amount numeric,
  p_payment_method text,
  p_is_restocked boolean,
  p_reason text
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

  insert into public.refunds (
    business_id, sale_id, request_id, refund_year, refund_seq, items, unit_count, amount_rupees,
    round_off, payment_method, is_restocked, reason
  )
  select v_business_id, v_sale.id, p_request_id, v_year, coalesce(max(refunds.refund_seq), 0) + 1,
    v_items, v_units, v_amount, v_amount - v_exact, p_payment_method, p_is_restocked,
    nullif(btrim(p_reason), '')
  from public.refunds
  where refunds.business_id = v_business_id and refunds.refund_year = v_year
  returning * into v_refund;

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

-- As before, with the refunds taken off.
create or replace function public.get_bill_totals()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with bills as (
    select
      count(*) as count,
      coalesce(sum(sales.total_rupees), 0) as total,
      count(*) filter (where sales.payment_method = 'upi') as upi_count,
      coalesce(sum(sales.total_rupees) filter (where sales.payment_method = 'upi'), 0) as upi,
      count(*) filter (where sales.payment_method = 'cash') as cash_count,
      coalesce(sum(sales.total_rupees) filter (where sales.payment_method = 'cash'), 0) as cash
    from public.sales
    where sales.business_id = public.inventory_business_id()
  ), given as (
    select
      coalesce(sum(refunds.amount_rupees), 0) as total,
      coalesce(sum(refunds.amount_rupees) filter (where refunds.payment_method = 'upi'), 0) as upi,
      coalesce(sum(refunds.amount_rupees) filter (where refunds.payment_method = 'cash'), 0) as cash
    from public.refunds
    where refunds.business_id = public.inventory_business_id()
  )
  select jsonb_build_object(
    'count', bills.count,
    'total', bills.total - given.total,
    'upi_count', bills.upi_count,
    'upi', bills.upi - given.upi,
    'cash_count', bills.cash_count,
    'cash', bills.cash - given.cash,
    'refunded', given.total
  )
  from bills, given;
$$;

revoke execute on function public.refund_sale(uuid, uuid, jsonb, numeric, text, boolean, text) from public, anon;
grant execute on function public.refund_sale(uuid, uuid, jsonb, numeric, text, boolean, text) to authenticated;

commit;

notify pgrst, 'reload schema';
