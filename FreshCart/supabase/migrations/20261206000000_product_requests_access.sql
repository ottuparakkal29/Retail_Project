-- RLS for public.product_requests (table already created). customer_id and
-- fulfilled_by_business_id are profiles.id / business_profiles.id.
alter table public.product_requests enable row level security;

grant select, insert, update on public.product_requests to authenticated;

drop policy if exists "Customers can create their own product requests" on public.product_requests;
create policy "Customers can create their own product requests"
  on public.product_requests for insert to authenticated
  with check (
    status = 'open'
    and fulfilled_by_business_id is null
    and exists (
      select 1 from public.profiles
      where profiles.id = product_requests.customer_id
        and profiles.auth_user_id = auth.uid()
        and profiles.role = 'customer'
    )
  );

drop policy if exists "Customers can read their own product requests" on public.product_requests;
create policy "Customers can read their own product requests"
  on public.product_requests for select to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = product_requests.customer_id
        and profiles.auth_user_id = auth.uid()
    )
  );

drop policy if exists "Approved businesses can read open product requests" on public.product_requests;
create policy "Approved businesses can read open product requests"
  on public.product_requests for select to authenticated
  using (
    status = 'open'
    and exists (
      select 1
      from public.business_profiles bp
      join public.profiles p on p.id = bp.user_id
      where p.auth_user_id = auth.uid() and bp.approval_status = 'approved'
    )
  );

drop policy if exists "Approved businesses can fulfil open product requests" on public.product_requests;
create policy "Approved businesses can fulfil open product requests"
  on public.product_requests for update to authenticated
  using (
    status = 'open'
    and exists (
      select 1
      from public.business_profiles bp
      join public.profiles p on p.id = bp.user_id
      where p.auth_user_id = auth.uid() and bp.approval_status = 'approved'
    )
  )
  with check (
    status = 'fulfilled'
    and exists (
      select 1
      from public.business_profiles bp
      join public.profiles p on p.id = bp.user_id
      where p.auth_user_id = auth.uid()
        and bp.approval_status = 'approved'
        and bp.id = product_requests.fulfilled_by_business_id
    )
  );

-- Customers must be able to see the name of the shop that fulfilled their request;
-- approved business profiles are already publicly readable.
