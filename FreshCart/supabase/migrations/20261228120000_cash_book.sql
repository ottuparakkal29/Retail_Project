-- Daily cash book: the cash that should be in the shop's drawer, and what was really counted.
-- Needs 20261228090000_expenses.sql and 20261228110000_customer_credit.sql. Safe to run more
-- than once. It only reads bills, refunds, credit, expenses and orders.
begin;

-- Cash put in or taken out by hand. Bills, refunds, credit and expenses are counted by themselves.
create table if not exists public.cash_entries (
  -- Made by the page, so sending the same entry twice saves it once.
  id uuid primary key,
  business_id uuid not null references public.business_profiles (id) on delete cascade,
  cash_date date not null check (cash_date between '2000-01-01' and '2100-12-31'),
  -- In: orders, added, other_in. Out: owner, bank, supplier, other_out.
  reason text not null check (
    reason in ('orders', 'added', 'other_in', 'owner', 'bank', 'supplier', 'other_out')
  ),
  is_in boolean not null generated always as (reason in ('orders', 'added', 'other_in')) stored,
  amount_rupees numeric(12, 2) not null check (amount_rupees between 0.01 and 99999999),
  note text check (length(note) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists cash_entries_business_date_idx
  on public.cash_entries (business_id, cash_date);

create table if not exists public.cash_days (
  business_id uuid not null references public.business_profiles (id) on delete cascade,
  cash_date date not null,
  -- Typed by the shop. Without it, the day starts with what the day before ended with.
  opening_rupees numeric(12, 2) check (opening_rupees between 0 and 99999999),
  counted_rupees numeric(12, 2) check (counted_rupees between 0 and 99999999),
  counted_at timestamptz,
  primary key (business_id, cash_date),
  check ((counted_rupees is null) = (counted_at is null))
);

-- A shop sees only its own. Entries can be added and deleted, not changed.
alter table public.cash_entries enable row level security;
alter table public.cash_days enable row level security;
revoke all on public.cash_entries from public, anon, authenticated;
revoke all on public.cash_days from public, anon, authenticated;
grant select, insert, delete on public.cash_entries to authenticated;
drop policy if exists "Businesses can manage their own cash entries" on public.cash_entries;
create policy "Businesses can manage their own cash entries"
  on public.cash_entries for all to authenticated
  using (business_id = (select public.inventory_business_id()))
  with check (business_id = (select public.inventory_business_id()));

create or replace function public.cash_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Kolkata')::date;
$$;

-- Everything that put cash in the drawer (above 0) or took it out (below 0), both days included.
create or replace function public.cash_moves(p_business_id uuid, p_from date, p_to date)
returns table (
  id uuid,
  kind text,
  -- The bill or refund number, the customer, or the kind of expense or entry.
  label text,
  note text,
  amount numeric,
  saved_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with span as (
    select
      p_from::timestamp at time zone 'Asia/Kolkata' as starts,
      (p_to + 1)::timestamp at time zone 'Asia/Kolkata' as ends
  )
  select sales.id, 'bill', sales.bill_number, sales.customer_name,
    sales.total_rupees - coalesce(sales.credit_rupees, 0), sales.created_at
  from public.sales, span
  where sales.business_id = p_business_id and sales.payment_method = 'cash'
    and sales.created_at >= span.starts and sales.created_at < span.ends
  union all
  select refunds.id, 'refund', refunds.refund_number, refunds.reason,
    coalesce(refunds.credit_rupees, 0) - refunds.amount_rupees, refunds.created_at
  from public.refunds, span
  where refunds.business_id = p_business_id and refunds.payment_method = 'cash'
    and refunds.created_at >= span.starts and refunds.created_at < span.ends
  union all
  select credit_entries.id, 'credit', credit_customers.name, credit_entries.note,
    credit_entries.amount_rupees, credit_entries.created_at
  from public.credit_entries
  join public.credit_customers using (business_id, customer_phone)
  cross join span
  where credit_entries.business_id = p_business_id and credit_entries.kind = 'payment'
    and credit_entries.payment_method = 'cash'
    and credit_entries.created_at >= span.starts and credit_entries.created_at < span.ends
  union all
  select expenses.id, 'expense', expenses.category, expenses.note,
    -expenses.amount_rupees, expenses.created_at
  from public.expenses
  where expenses.business_id = p_business_id and expenses.payment_method = 'cash'
    and expenses.expense_date between p_from and p_to
  union all
  select cash_entries.id, 'entry', cash_entries.reason, cash_entries.note,
    case when cash_entries.is_in then 1 else -1 end * cash_entries.amount_rupees,
    cash_entries.created_at
  from public.cash_entries
  where cash_entries.business_id = p_business_id
    and cash_entries.cash_date between p_from and p_to;
$$;

-- What the drawer starts a day with: typed for that day, or carried on from the last day that was
-- counted or started. null before the cash book was started.
create or replace function public.cash_opening(p_business_id uuid, p_date date)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select cash_days.opening_rupees from public.cash_days
      where cash_days.business_id = p_business_id and cash_days.cash_date = p_date
    ),
    (
      select coalesce(last_day.counted_rupees, last_day.opening_rupees) + coalesce((
        select sum(move.amount)
        from public.cash_moves(
          p_business_id,
          -- A count already has everything of its day in it.
          last_day.cash_date + case when last_day.counted_rupees is null then 0 else 1 end,
          p_date - 1
        ) as move
      ), 0)
      from (
        select * from public.cash_days
        where cash_days.business_id = p_business_id and cash_days.cash_date < p_date
          and (cash_days.counted_rupees is not null or cash_days.opening_rupees is not null)
        order by cash_days.cash_date desc
        limit 1
      ) as last_day
    )
  );
$$;

-- One day of the shop's cash book. Without a date, today.
create or replace function public.get_cash_day(p_date date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.inventory_business_id();
  v_date date := coalesce(p_date, public.cash_today());
  v_day public.cash_days;
begin
  if v_business_id is null then
    raise exception 'Only business accounts have a cash book' using detail = 'NOT_A_BUSINESS';
  end if;
  select * into v_day from public.cash_days
  where cash_days.business_id = v_business_id and cash_days.cash_date = v_date;

  return (
    with moves as materialized (
      select * from public.cash_moves(v_business_id, v_date, v_date)
    ), opening as (
      select public.cash_opening(v_business_id, v_date) as amount
    ), orders_paid as (
      -- Paid in cash at the door or the counter. It is only in the drawer when the shop adds it.
      select count(*) as count, coalesce(sum(orders.total_amount), 0) as total
      from public.orders
      where orders.business_id = v_business_id and orders.status = 'delivered'
        and orders.payment_method = 'cod'
        and ((orders.status_times ->> 'delivered')::timestamptz at time zone 'Asia/Kolkata')::date
          = v_date
    )
    select jsonb_build_object(
      'date', v_date,
      'today', public.cash_today(),
      'opening', opening.amount,
      'opening_is_typed', v_day.opening_rupees is not null,
      'expected', opening.amount + (select coalesce(sum(moves.amount), 0) from moves),
      'counted', v_day.counted_rupees,
      'counted_at', v_day.counted_at,
      'changed_after_count', exists (select 1 from moves where moves.saved_at > v_day.counted_at),
      'bills', (select coalesce(sum(moves.amount), 0) from moves where moves.kind = 'bill'),
      'bill_count', (select count(*) from moves where moves.kind = 'bill'),
      'orders', orders_paid.total,
      'order_count', orders_paid.count,
      -- Everything else one by one. Bills are only added up, as there can be hundreds.
      'moves', (
        select coalesce(
          jsonb_agg(to_jsonb(moves) order by moves.saved_at desc, moves.id), '[]'::jsonb
        )
        from moves where moves.kind <> 'bill'
      )
    )
    from opening, orders_paid
  );
end;
$$;

-- The last days that were counted, newest first.
create or replace function public.get_cash_counts()
returns table (cash_date date, expected numeric, counted numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select
    days.cash_date,
    public.cash_opening(days.business_id, days.cash_date) + coalesce((
      select sum(move.amount)
      from public.cash_moves(days.business_id, days.cash_date, days.cash_date) as move
    ), 0),
    days.counted_rupees
  from (
    select * from public.cash_days
    where cash_days.business_id = public.inventory_business_id()
      and cash_days.counted_rupees is not null
    order by cash_days.cash_date desc
    limit 31
  ) as days
  order by days.cash_date desc;
$$;

-- Saves the morning cash ('opening') or the night's count ('counted'). null takes it away again.
create or replace function public.set_cash_day(p_date date, p_kind text, p_amount numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.inventory_business_id();
begin
  if v_business_id is null then
    raise exception 'Only business accounts have a cash book' using detail = 'NOT_A_BUSINESS';
  end if;
  if p_kind is null or p_kind not in ('opening', 'counted') then
    raise exception 'Choose the morning cash or the count' using detail = 'INVALID_KIND';
  end if;
  if p_date is null or p_date < '2000-01-01' or p_date > public.cash_today() then
    raise exception 'Choose today or an earlier day' using detail = 'INVALID_DATE';
  end if;
  if p_amount = 'NaN' or p_amount < 0 or p_amount > 99999999 or p_amount <> round(p_amount, 2) then
    raise exception 'Enter the amount in rupees' using detail = 'INVALID_AMOUNT';
  end if;

  if p_kind = 'opening' then
    insert into public.cash_days (business_id, cash_date, opening_rupees)
    values (v_business_id, p_date, p_amount)
    on conflict (business_id, cash_date) do update set opening_rupees = excluded.opening_rupees;
  else
    insert into public.cash_days (business_id, cash_date, counted_rupees, counted_at)
    values (v_business_id, p_date, p_amount, case when p_amount is not null then now() end)
    on conflict (business_id, cash_date) do update
    set counted_rupees = excluded.counted_rupees, counted_at = excluded.counted_at;
  end if;
end;
$$;

revoke execute on function public.cash_today() from public, anon, authenticated;
revoke execute on function public.cash_moves(uuid, date, date) from public, anon, authenticated;
revoke execute on function public.cash_opening(uuid, date) from public, anon, authenticated;
revoke execute on function public.get_cash_day(date) from public, anon;
grant execute on function public.get_cash_day(date) to authenticated;
revoke execute on function public.get_cash_counts() from public, anon;
grant execute on function public.get_cash_counts() to authenticated;
revoke execute on function public.set_cash_day(date, text, numeric) from public, anon;
grant execute on function public.set_cash_day(date, text, numeric) to authenticated;

commit;

notify pgrst, 'reload schema';
