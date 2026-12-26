-- Security fixes. No accounts, shops or files are changed or deleted. Safe to run more than once.

-- 1. Licence files: private. Only the shop that uploaded a file and admins can open it.
update storage.buckets set public = false where id = 'business-licenses';

drop policy if exists "Anyone can view business licenses" on storage.objects;
drop policy if exists "Owners and admins can view business licenses" on storage.objects;
create policy "Owners and admins can view business licenses"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'business-licenses'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (
        select 1
        from public.profiles
        where profiles.id = (select auth.uid())
          and profiles.role = 'admin'
      )
    )
  );

-- 2. Accounts: people can edit their own name, phone and address, but not their role.
revoke insert, update on public.profiles from anon, authenticated;
grant insert (id, full_name, phone, address) on public.profiles to authenticated;
grant update (full_name, phone, address, updated_at) on public.profiles to authenticated;

-- 3. Shops: only an admin can approve a shop. Owners can still edit their details and send a
-- rejected application in again (status 'pending').
-- Runs as the caller on purpose: sign-up, admin_review_business and the Supabase dashboard use
-- other database roles, so this only limits requests coming straight from the app.
create or replace function public.guard_business_approval()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if exists (
    select 1
    from public.profiles
    where profiles.id = auth.uid()
      and profiles.role = 'admin'
  ) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.approval_status is distinct from 'pending'
      or new.approved_by is not null
      or new.approved_at is not null then
      raise exception 'Only an admin can approve a business' using errcode = '42501';
    end if;
  elsif (
      new.approval_status is distinct from old.approval_status
      and new.approval_status is distinct from 'pending'
    )
    or (new.approved_by is distinct from old.approved_by and new.approved_by is not null)
    or (new.approved_at is distinct from old.approved_at and new.approved_at is not null) then
    raise exception 'Only an admin can approve a business' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_business_approval on public.business_profiles;
create trigger guard_business_approval
  before insert or update on public.business_profiles
  for each row execute function public.guard_business_approval();

notify pgrst, 'reload schema';
