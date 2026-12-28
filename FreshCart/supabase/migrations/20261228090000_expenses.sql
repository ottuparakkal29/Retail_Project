-- Expenses: what running the shop costs, such as rent and salaries. Safe to run more than once.
-- What the shop buys to sell again belongs in purchases.
begin;

create table if not exists public.expenses (
  -- Made by the page, so sending the same expense twice saves it once.
  id uuid primary key,
  business_id uuid not null references public.business_profiles (id) on delete cascade,
  category text not null check (length(btrim(category)) between 1 and 40),
  amount_rupees numeric(12, 2) not null check (amount_rupees between 0.01 and 99999999),
  expense_date date not null check (expense_date between '2000-01-01' and '2100-12-31'),
  payment_method text not null check (payment_method in ('cash', 'upi', 'bank')),
  note text check (length(note) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists expenses_business_date_idx
  on public.expenses (business_id, expense_date desc, created_at desc);

-- A shop sees and changes only its own expenses.
alter table public.expenses enable row level security;
revoke all on public.expenses from anon, authenticated;
grant select, insert, update, delete on public.expenses to authenticated;
drop policy if exists "Businesses can manage their own expenses" on public.expenses;
create policy "Businesses can manage their own expenses"
  on public.expenses for all to authenticated
  using (business_id = (select public.inventory_business_id()))
  with check (business_id = (select public.inventory_business_id()));

commit;

notify pgrst, 'reload schema';
