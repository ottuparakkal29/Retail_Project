-- Delivery staff access for assignment, partner mode, and OTP verification.

alter table public.delivery_staff enable row level security;

grant select on public.delivery_staff to authenticated;
grant insert, update, delete on public.delivery_staff to authenticated;
grant update (delivery_staff_id) on public.orders to authenticated;
grant execute on function public.verify_delivery_otp(uuid, text) to authenticated;

drop policy if exists "Businesses can manage their delivery staff" on public.delivery_staff;
create policy "Businesses can manage their delivery staff"
  on public.delivery_staff
  for all
  to authenticated
  using (
    exists (
      select 1
      from public.profiles
      join public.business_profiles on business_profiles.user_id = profiles.id
      where profiles.auth_user_id = (select auth.uid())
        and profiles.role = 'business'
        and business_profiles.approval_status = 'approved'
        and business_profiles.id = delivery_staff.business_id
    )
  )
  with check (
    exists (
      select 1
      from public.profiles
      join public.business_profiles on business_profiles.user_id = profiles.id
      where profiles.auth_user_id = (select auth.uid())
        and profiles.role = 'business'
        and business_profiles.approval_status = 'approved'
        and business_profiles.id = delivery_staff.business_id
    )
  );

drop policy if exists "Delivery partners can read their staff row" on public.delivery_staff;
create policy "Delivery partners can read their staff row"
  on public.delivery_staff
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (
      user_id is null
      and exists (
        select 1 from public.profiles
        where profiles.auth_user_id = (select auth.uid())
          and profiles.phone = delivery_staff.phone
      )
    )
  );

drop policy if exists "Delivery partners can read assigned orders" on public.orders;
create policy "Delivery partners can read assigned orders"
  on public.orders
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.delivery_staff
      where delivery_staff.id = orders.delivery_staff_id
        and delivery_staff.is_active = true
        and (
          delivery_staff.user_id = (select auth.uid())
          or (
            delivery_staff.user_id is null
            and exists (
              select 1 from public.profiles
              where profiles.auth_user_id = (select auth.uid())
                and profiles.phone = delivery_staff.phone
            )
          )
        )
    )
  );
