-- RLS for the Phase 4 B2B supply chain tables.
-- Assumes b2b_suppliers.user_id = auth.users.id and b2b_orders.retailer_business_id = business_profiles.id.

create or replace function public.is_admin_user()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where auth_user_id = auth.uid() and role = 'admin');
$$;

create or replace function public.owns_business(p_business_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.business_profiles bp
    join public.profiles p on p.id = bp.user_id
    where bp.id = p_business_id and p.auth_user_id = auth.uid()
  );
$$;

create or replace function public.owns_supplier(p_supplier_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.b2b_suppliers where id = p_supplier_id and user_id = auth.uid());
$$;

alter table public.b2b_suppliers enable row level security;
alter table public.b2b_products enable row level security;
alter table public.b2b_orders enable row level security;
alter table public.b2b_order_items enable row level security;

drop policy if exists "b2b suppliers read" on public.b2b_suppliers;
create policy "b2b suppliers read" on public.b2b_suppliers for select to authenticated
  using (user_id = auth.uid() or public.is_admin_user() or (approval_status = 'approved' and is_active));

drop policy if exists "b2b suppliers insert own" on public.b2b_suppliers;
create policy "b2b suppliers insert own" on public.b2b_suppliers for insert to authenticated
  with check (user_id = auth.uid() and approval_status = 'pending');

drop policy if exists "b2b suppliers update own" on public.b2b_suppliers;
create policy "b2b suppliers update own" on public.b2b_suppliers for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "b2b suppliers admin update" on public.b2b_suppliers;
create policy "b2b suppliers admin update" on public.b2b_suppliers for update to authenticated
  using (public.is_admin_user()) with check (public.is_admin_user());

-- Suppliers must not self-approve.
create or replace function public.b2b_suppliers_guard_approval()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.approval_status is distinct from old.approval_status and not public.is_admin_user() then
    new.approval_status := old.approval_status;
  end if;
  return new;
end $$;
drop trigger if exists b2b_suppliers_guard_approval on public.b2b_suppliers;
create trigger b2b_suppliers_guard_approval before update on public.b2b_suppliers
  for each row execute function public.b2b_suppliers_guard_approval();

drop policy if exists "b2b products read" on public.b2b_products;
create policy "b2b products read" on public.b2b_products for select to authenticated
  using (
    public.owns_supplier(supplier_id) or public.is_admin_user()
    or (is_active and exists (select 1 from public.b2b_suppliers s where s.id = supplier_id and s.approval_status = 'approved' and s.is_active))
  );

drop policy if exists "b2b products manage own" on public.b2b_products;
create policy "b2b products manage own" on public.b2b_products for all to authenticated
  using (public.owns_supplier(supplier_id)) with check (public.owns_supplier(supplier_id));

drop policy if exists "b2b orders read" on public.b2b_orders;
create policy "b2b orders read" on public.b2b_orders for select to authenticated
  using (public.owns_business(retailer_business_id) or public.owns_supplier(supplier_id) or public.is_admin_user());

drop policy if exists "b2b orders retailer insert" on public.b2b_orders;
create policy "b2b orders retailer insert" on public.b2b_orders for insert to authenticated
  with check (public.owns_business(retailer_business_id) and status = 'pending');

drop policy if exists "b2b orders supplier update" on public.b2b_orders;
create policy "b2b orders supplier update" on public.b2b_orders for update to authenticated
  using (public.owns_supplier(supplier_id)) with check (public.owns_supplier(supplier_id));

drop policy if exists "b2b orders retailer sync" on public.b2b_orders;
create policy "b2b orders retailer sync" on public.b2b_orders for update to authenticated
  using (public.owns_business(retailer_business_id) and status = 'delivered')
  with check (public.owns_business(retailer_business_id) and status = 'delivered');

drop policy if exists "b2b order items read" on public.b2b_order_items;
create policy "b2b order items read" on public.b2b_order_items for select to authenticated
  using (exists (
    select 1 from public.b2b_orders o where o.id = b2b_order_id
    and (public.owns_business(o.retailer_business_id) or public.owns_supplier(o.supplier_id) or public.is_admin_user())
  ));

drop policy if exists "b2b order items retailer insert" on public.b2b_order_items;
create policy "b2b order items retailer insert" on public.b2b_order_items for insert to authenticated
  with check (exists (
    select 1 from public.b2b_orders o where o.id = b2b_order_id and public.owns_business(o.retailer_business_id)
  ));
