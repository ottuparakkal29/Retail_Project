-- Staff: who works in the shop, their daily attendance and their monthly salary.
-- Needs 20261228090000_expenses.sql and 20261228120000_cash_book.sql. Safe to run more than once.
-- A paid salary is saved as an expense, so the cash book and the real profit count it.
begin;

create table if not exists public.employees (
  -- Made by the page, so sending the same person twice saves them once.
  id uuid primary key,
  business_id uuid not null references public.business_profiles (id) on delete cascade,
  name text not null check (length(btrim(name)) between 2 and 100),
  phone text not null check (phone ~ '^[0-9]{10}$'),
  role text not null check (length(btrim(role)) between 1 and 40),
  salary_type text not null check (salary_type in ('monthly', 'daily')),
  -- In whole rupees, for a month or for a day.
  rate_rupees numeric(12, 2) not null
    check (rate_rupees between 1 and 9999999 and rate_rupees = round(rate_rupees)),
  -- Someone who left stays here, for their old salaries.
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (business_id, id)
);

create table if not exists public.staff_attendance (
  business_id uuid not null,
  employee_id uuid not null,
  attendance_date date not null,
  status text not null check (status in ('present', 'half_day', 'absent')),
  primary key (employee_id, attendance_date),
  foreign key (business_id, employee_id)
    references public.employees (business_id, id) on delete cascade
);
create index if not exists staff_attendance_business_date_idx
  on public.staff_attendance (business_id, attendance_date);

create table if not exists public.payroll_entries (
  business_id uuid not null,
  employee_id uuid not null,
  -- The first day of the month.
  month date not null check (extract(day from month) = 1),
  -- Typed by the shop: days worked for a daily wage, days of leave for a monthly salary. Without
  -- it, they come from the attendance.
  days numeric(3, 1) check (days between 0 and 31 and days * 2 = round(days * 2)),
  -- Leave is not taken off a monthly salary.
  is_leave_paid boolean not null default false,
  advance_rupees numeric(12, 2) not null default 0
    check (advance_rupees between 0 and 9999999 and advance_rupees = round(advance_rupees)),
  payment_method text not null default 'upi' check (payment_method in ('cash', 'upi')),
  -- Set once it is paid, with everything on the slip as it was then.
  paid_at timestamptz,
  slip jsonb,
  expense_id uuid references public.expenses (id) on delete set null,
  primary key (employee_id, month),
  foreign key (business_id, employee_id)
    references public.employees (business_id, id) on delete cascade,
  check ((paid_at is null) = (slip is null))
);
create index if not exists payroll_entries_business_month_idx
  on public.payroll_entries (business_id, month);
create index if not exists payroll_entries_expense_idx on public.payroll_entries (expense_id);

-- A shop sees only its own. Attendance and salaries are written by the functions below.
alter table public.employees enable row level security;
alter table public.staff_attendance enable row level security;
alter table public.payroll_entries enable row level security;
revoke all on public.employees from public, anon, authenticated;
revoke all on public.staff_attendance from public, anon, authenticated;
revoke all on public.payroll_entries from public, anon, authenticated;
grant select, insert, update on public.employees to authenticated;
grant select on public.staff_attendance to authenticated;
grant select on public.payroll_entries to authenticated;
drop policy if exists "Businesses can manage their own employees" on public.employees;
create policy "Businesses can manage their own employees"
  on public.employees for all to authenticated
  using (business_id = (select public.inventory_business_id()))
  with check (business_id = (select public.inventory_business_id()));
drop policy if exists "Businesses can read their own attendance" on public.staff_attendance;
create policy "Businesses can read their own attendance"
  on public.staff_attendance for select to authenticated
  using (business_id = (select public.inventory_business_id()));
drop policy if exists "Businesses can read their own payroll" on public.payroll_entries;
create policy "Businesses can read their own payroll"
  on public.payroll_entries for select to authenticated
  using (business_id = (select public.inventory_business_id()));

-- p_rows has a status for each employee: {"<id>": "present"}.
create or replace function public.save_attendance(p_date date, p_rows jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.inventory_business_id();
begin
  if v_business_id is null then
    raise exception 'Only business accounts can keep attendance' using detail = 'NOT_A_BUSINESS';
  end if;
  if p_date is null or p_date < '2000-01-01' or p_date > public.cash_today() then
    raise exception 'Choose today or an earlier day' using detail = 'INVALID_DATE';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'object' or exists (
    select 1 from jsonb_each_text(p_rows) as entry
    where entry.value is null or entry.value not in ('present', 'half_day', 'absent')
  ) then
    raise exception 'Choose present, half day or absent' using detail = 'INVALID_STATUS';
  end if;
  if exists (
    select 1 from jsonb_each_text(p_rows) as entry
    where not exists (
      select 1 from public.employees
      where employees.id::text = entry.key and employees.business_id = v_business_id
    )
  ) then
    raise exception 'This person is not in your staff list' using detail = 'NOT_FOUND';
  end if;
  insert into public.staff_attendance (business_id, employee_id, attendance_date, status)
  select v_business_id, entry.key::uuid, p_date, entry.value
  from jsonb_each_text(p_rows) as entry
  -- Always the same order, so two devices saving at once cannot block each other.
  order by entry.key
  on conflict (employee_id, attendance_date) do update set status = excluded.status;
end;
$$;

-- Keeps what was typed for a salary that is not paid yet.
create or replace function public.save_payroll_entry(
  p_employee_id uuid,
  p_month date,
  p_days numeric,
  p_is_leave_paid boolean,
  p_advance numeric,
  p_payment_method text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.inventory_business_id();
begin
  if v_business_id is null or not exists (
    select 1 from public.employees
    where employees.id = p_employee_id and employees.business_id = v_business_id
  ) then
    raise exception 'This person is not in your staff list' using detail = 'NOT_FOUND';
  end if;
  if p_month is null or p_month > public.cash_today() then
    raise exception 'Choose this month or an earlier one' using detail = 'INVALID_DATE';
  end if;
  insert into public.payroll_entries (
    business_id, employee_id, month, days, is_leave_paid, advance_rupees, payment_method
  )
  values (
    v_business_id, p_employee_id, p_month, p_days, p_is_leave_paid, p_advance, p_payment_method
  )
  on conflict (employee_id, month) do update
  set days = excluded.days,
      is_leave_paid = excluded.is_leave_paid,
      advance_rupees = excluded.advance_rupees,
      payment_method = excluded.payment_method
  where payroll_entries.paid_at is null;
  if not found then
    raise exception 'This salary is already paid. Undo it first to change it.'
      using detail = 'ALREADY_PAID';
  end if;
end;
$$;

-- Pays one month's salary: works it out, keeps the slip and adds it to the expenses. p_net is
-- what the shop sees: if it is different by now, nothing is paid. Paying twice pays once.
create or replace function public.pay_salary(
  p_employee_id uuid,
  p_month date,
  p_days numeric,
  p_is_leave_paid boolean,
  p_advance numeric,
  p_payment_method text,
  p_net numeric
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.inventory_business_id();
  v_employee public.employees;
  v_days numeric;
  v_deduction numeric := 0;
  v_gross numeric;
  v_net numeric;
  v_number text;
  v_expense_id uuid;
begin
  if v_business_id is null then
    raise exception 'Only business accounts can pay salaries' using detail = 'NOT_A_BUSINESS';
  end if;
  -- One at a time, so that slip numbers follow each other and nobody is paid twice.
  perform pg_advisory_xact_lock(hashtextextended('salary:' || v_business_id::text, 0));
  if exists (
    select 1 from public.payroll_entries
    where payroll_entries.business_id = v_business_id
      and payroll_entries.employee_id = p_employee_id
      and payroll_entries.month = p_month and payroll_entries.paid_at is not null
  ) then
    return;
  end if;
  perform public.save_payroll_entry(
    p_employee_id, p_month, p_days, p_is_leave_paid, p_advance, p_payment_method
  );
  select * into v_employee from public.employees where employees.id = p_employee_id;

  select coalesce(p_days, sum(
    case
      when staff_attendance.status = 'half_day' then 0.5
      when (staff_attendance.status = 'present') = (v_employee.salary_type = 'daily') then 1
      else 0
    end
  ), 0) into v_days
  from public.staff_attendance
  where staff_attendance.employee_id = p_employee_id
    and staff_attendance.attendance_date >= p_month
    and staff_attendance.attendance_date < p_month + interval '1 month';
  if v_employee.salary_type = 'daily' then
    v_gross := round(v_days * v_employee.rate_rupees);
  else
    -- A month counts as 30 days.
    if not p_is_leave_paid then
      v_deduction := least(
        round(v_days * v_employee.rate_rupees / 30), v_employee.rate_rupees
      );
    end if;
    v_gross := v_employee.rate_rupees - v_deduction;
  end if;
  if v_gross <= 0 then
    raise exception 'There is no salary to pay. Check the attendance.'
      using detail = 'NOTHING_TO_PAY';
  end if;
  if p_advance > v_gross then
    raise exception 'The advance is more than the salary of ₹%', trim_scale(v_gross)
      using detail = 'ADVANCE_TOO_HIGH';
  end if;
  v_net := v_gross - p_advance;
  if p_net is distinct from v_net then
    raise exception 'The attendance or the salary has changed. Check it and try again.'
      using detail = 'SALARY_CHANGED';
  end if;

  select 'SLIP-' || to_char(p_month, 'YYYYMM') || '-' || lpad((coalesce(max(
    split_part(payroll_entries.slip ->> 'number', '-', 3)::integer
  ), 0) + 1)::text, 3, '0') into v_number
  from public.payroll_entries
  where payroll_entries.business_id = v_business_id and payroll_entries.month = p_month;

  -- When the advance was the whole salary, no money is paid now.
  if v_net > 0 then
    v_expense_id := gen_random_uuid();
    insert into public.expenses (
      id, business_id, category, amount_rupees, expense_date, payment_method, note
    )
    values (
      v_expense_id, v_business_id, 'Salary', v_net, public.cash_today(), p_payment_method,
      v_employee.name || ' · ' || to_char(p_month, 'FMMonth YYYY') || ' · ' || v_number
    );
  end if;
  update public.payroll_entries
  set paid_at = now(),
      expense_id = v_expense_id,
      slip = jsonb_build_object(
        'number', v_number,
        'name', v_employee.name,
        'phone', v_employee.phone,
        'role', v_employee.role,
        'salary_type', v_employee.salary_type,
        'rate', v_employee.rate_rupees,
        'days', v_days,
        'is_leave_paid', p_is_leave_paid,
        'deduction', v_deduction,
        'gross', v_gross,
        'advance', p_advance,
        'net', v_net
      )
  where payroll_entries.employee_id = p_employee_id and payroll_entries.month = p_month;
end;
$$;

-- Takes a payment back, with its expense.
create or replace function public.undo_salary(p_employee_id uuid, p_month date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := public.inventory_business_id();
  v_expense_id uuid;
begin
  select payroll_entries.expense_id into v_expense_id
  from public.payroll_entries
  where payroll_entries.business_id = v_business_id
    and payroll_entries.employee_id = p_employee_id and payroll_entries.month = p_month
  for update;
  update public.payroll_entries
  set paid_at = null, slip = null, expense_id = null
  where payroll_entries.business_id = v_business_id
    and payroll_entries.employee_id = p_employee_id and payroll_entries.month = p_month;
  delete from public.expenses where expenses.id = v_expense_id;
end;
$$;

-- The expense of a paid salary changes only together with its slip.
create or replace function public.keep_salary_expense()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.payroll_entries where payroll_entries.expense_id = old.id)
    -- Not when the whole shop is being deleted.
    and exists (select 1 from public.business_profiles where business_profiles.id = old.business_id)
  then
    raise exception 'This salary was paid in Accounting. Undo it there to change it.'
      using detail = 'SALARY_EXPENSE';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
drop trigger if exists expenses_keep_salary on public.expenses;
create trigger expenses_keep_salary
before update or delete on public.expenses
for each row execute function public.keep_salary_expense();

-- The money that came in and went out in a month, newest first. The sales of a day are added up.
create or replace function public.get_day_book(p_month date)
returns table (
  id text,
  happened_at timestamptz,
  title text,
  category text,
  is_income boolean,
  -- null when it was not recorded.
  mode text,
  amount numeric,
  reference text
)
language sql
stable
security definer
set search_path = ''
as $$
  with shop as (
    select
      public.inventory_business_id() as id,
      date_trunc('month', p_month)::date as first_day,
      (date_trunc('month', p_month) + interval '1 month')::date as next_month
  ), span as (
    select shop.*,
      shop.first_day::timestamp at time zone 'Asia/Kolkata' as starts,
      shop.next_month::timestamp at time zone 'Asia/Kolkata' as ends
    from shop
  ), rows as (
    select
      'bills ' || (sales.created_at at time zone 'Asia/Kolkata')::date
        || coalesce(sales.payment_method, '') as id,
      max(sales.created_at) as happened_at,
      'Counter sales · ' || count(*) || case when count(*) = 1 then ' bill' else ' bills' end as title,
      'Sales' as category, true as is_income, sales.payment_method as mode,
      sum(sales.total_rupees - coalesce(sales.credit_rupees, 0)) as amount, null as reference
    from public.sales, span
    where sales.business_id = span.id and sales.created_at >= span.starts
      and sales.created_at < span.ends and sales.payment_method is distinct from 'credit'
    group by (sales.created_at at time zone 'Asia/Kolkata')::date, sales.payment_method
    union all
    select
      'orders ' || (delivered.at at time zone 'Asia/Kolkata')::date || orders.payment_method,
      max(delivered.at),
      'Online orders · ' || count(*) || ' delivered',
      'Sales', true, case when orders.payment_method = 'cod' then 'cash' else 'upi' end,
      sum(orders.total_amount), null
    from span
    join public.orders on orders.business_id = span.id and orders.status = 'delivered'
    cross join lateral (
      select (orders.status_times ->> 'delivered')::timestamptz as at
    ) as delivered
    where delivered.at >= span.starts and delivered.at < span.ends
    group by (delivered.at at time zone 'Asia/Kolkata')::date, orders.payment_method
    union all
    select credit_entries.id::text, credit_entries.created_at,
      credit_customers.name || ' paid credit', 'Credit Paid', true,
      credit_entries.payment_method, credit_entries.amount_rupees, null
    from span
    join public.credit_entries
      on credit_entries.business_id = span.id and credit_entries.kind = 'payment'
    join public.credit_customers using (business_id, customer_phone)
    where credit_entries.created_at >= span.starts and credit_entries.created_at < span.ends
    union all
    select refunds.id::text, refunds.created_at, 'Refund to customer', 'Refund', false,
      refunds.payment_method,
      refunds.amount_rupees - coalesce(refunds.credit_rupees, 0), refunds.refund_number
    from public.refunds, span
    where refunds.business_id = span.id and refunds.created_at >= span.starts
      and refunds.created_at < span.ends and refunds.payment_method <> 'credit'
    union all
    select purchases.id::text,
      purchases.bill_date::timestamp at time zone 'Asia/Kolkata',
      'Stock from ' || purchases.supplier_name, 'Supplier Purchase', false, null,
      purchases.total_rupees, purchases.bill_number
    from public.purchases, span
    where purchases.business_id = span.id and purchases.is_paid
      and purchases.cancelled_at is null
      and purchases.bill_date >= span.first_day and purchases.bill_date < span.next_month
    union all
    select expenses.id::text,
      case
        when (expenses.created_at at time zone 'Asia/Kolkata')::date = expenses.expense_date
          then expenses.created_at
        else expenses.expense_date::timestamp at time zone 'Asia/Kolkata'
      end,
      case when expenses.category = 'Salary' and payroll_entries.slip is not null
        then (payroll_entries.slip ->> 'name') || ' — '
          || to_char(payroll_entries.month, 'FMMonth YYYY') || ' Salary ('
          || (payroll_entries.slip ->> 'role') || ')'
        else coalesce(nullif(expenses.note, ''), expenses.category) end,
      case when expenses.category = 'Salary' then 'Staff Salary' else expenses.category end,
      false, expenses.payment_method, expenses.amount_rupees, payroll_entries.slip ->> 'number'
    from span
    join public.expenses on expenses.business_id = span.id
      and expenses.expense_date >= span.first_day and expenses.expense_date < span.next_month
    left join public.payroll_entries on payroll_entries.expense_id = expenses.id
  )
  select * from rows order by rows.happened_at desc, rows.id;
$$;

revoke execute on function public.keep_salary_expense() from public, anon, authenticated;
revoke execute on function public.save_attendance(date, jsonb) from public, anon;
grant execute on function public.save_attendance(date, jsonb) to authenticated;
revoke execute on function public.save_payroll_entry(uuid, date, numeric, boolean, numeric, text)
  from public, anon;
grant execute on function public.save_payroll_entry(uuid, date, numeric, boolean, numeric, text)
  to authenticated;
revoke execute on function public.pay_salary(uuid, date, numeric, boolean, numeric, text, numeric)
  from public, anon;
grant execute on function public.pay_salary(uuid, date, numeric, boolean, numeric, text, numeric)
  to authenticated;
revoke execute on function public.undo_salary(uuid, date) from public, anon;
grant execute on function public.undo_salary(uuid, date) to authenticated;
revoke execute on function public.get_day_book(date) from public, anon;
grant execute on function public.get_day_book(date) to authenticated;

commit;

notify pgrst, 'reload schema';
