-- The admin's approvals page, the shop's business profile with its photos, and the customer's
-- profile. "On the waiting list" is approval_status 'rejected', as before. Safe to run twice.
begin;

alter table public.business_profiles add column if not exists applicant_reply text;
alter table public.business_profiles add column if not exists submitted_at timestamptz;
alter table public.business_profiles add column if not exists informed_at timestamptz;
alter table public.business_profiles
  add column if not exists reupload_count integer not null default 0;

create table if not exists public.business_documents (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.business_profiles (id) on delete cascade,
  label text not null check (length(btrim(label)) between 1 and 60),
  category text not null
    check (category in ('Store / Facility Photo', 'Trade License', 'Registration Proof')),
  -- In the private business-licenses folder.
  path text not null check (length(path) between 3 and 300),
  flagged_issue text,
  uploaded_at timestamptz not null default now(),
  unique (business_id, path)
);
-- Read and changed only through the functions below.
alter table public.business_documents enable row level security;
revoke all on public.business_documents from anon, authenticated;

insert into public.business_documents (business_id, label, category, path, uploaded_at)
select business_profiles.id, 'Business licence', 'Trade License',
  business_profiles.license_document_path, business_profiles.created_at
from public.business_profiles
where length(business_profiles.license_document_path) between 3 and 300
  and not exists (
    select 1 from public.business_documents
    where business_documents.business_id = business_profiles.id
  )
on conflict do nothing;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where profiles.auth_user_id = auth.uid() and profiles.role = 'admin'
  );
$$;

create or replace function public.require_admin()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only the FreshCart admin can do this' using errcode = '42501';
  end if;
  return (select profiles.id from public.profiles where profiles.auth_user_id = auth.uid());
end;
$$;

-- Anyone can buy from a retailer or a wholesaler. From a manufacturer only an approved shop that
-- sells on can. The manufacturer sees its own shop, and the admin sees every shop.
create or replace function public.can_buy_from(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_profiles as seller
    left join public.business_profiles as buyer on buyer.id = public.inventory_business_id()
    where seller.id = p_business_id
      and (
        not public.sells_in_bulk(seller.business_type)
        or buyer.id = seller.id
        or (
          buyer.approval_status = 'approved'
          and lower(btrim(buyer.business_type)) in ('retailer', 'wholesaler', 'distributor')
        )
        or public.is_admin()
      )
  );
$$;

-- Everything about a shop's application, for its owner and the admin only.
create or replace function public.business_dossier(p_business_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', shop.id,
    'status', shop.approval_status,
    'business_name', shop.business_name,
    'business_type', shop.business_type,
    'contact_name', shop.contact_name,
    'contact_phone', shop.contact_phone,
    'contact_email', shop.contact_email,
    'license_number', shop.license_number,
    'gstin', shop.gstin,
    'fssai_number', shop.fssai_number,
    'district', shop.district,
    'taluk', shop.taluk,
    'village', shop.village,
    'address', shop.address,
    'issue_note', case when shop.approval_status = 'rejected' then shop.rejection_reason end,
    'applicant_reply', shop.applicant_reply,
    'submitted_at', coalesce(shop.submitted_at, shop.created_at),
    'informed_at', case
      when shop.approval_status = 'rejected' then coalesce(shop.informed_at, shop.updated_at)
    end,
    'approved_at', case when shop.approval_status = 'approved' then shop.approved_at end,
    'reupload_count', shop.reupload_count,
    'documents', (
      select coalesce(
        jsonb_agg(
          to_jsonb(business_documents) - 'business_id'
          order by business_documents.uploaded_at, business_documents.id
        ),
        '[]'::jsonb
      )
      from public.business_documents
      where business_documents.business_id = shop.id
    )
  )
  from public.business_profiles as shop
  where shop.id = p_business_id;
$$;

create or replace function public.get_my_business()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select public.business_dossier(business_profiles.id)
  from public.business_profiles
  where business_profiles.user_id = auth.uid();
$$;

create or replace function public.admin_list_businesses()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return (
    select coalesce(
      jsonb_agg(
        public.business_dossier(business_profiles.id)
        order by coalesce(business_profiles.submitted_at, business_profiles.created_at) desc,
          business_profiles.id
      ),
      '[]'::jsonb
    )
    from public.business_profiles
  );
end;
$$;

-- approve: opens the shop. inform: tells the owner what to fix; the shop waits. reopen: back to
-- the shops to check, which closes a shop that was open.
create or replace function public.admin_decide_business(
  p_business_id uuid,
  p_decision text,
  p_message text default null,
  p_document_ids uuid[] default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_id uuid := public.require_admin();
  v_shop public.business_profiles;
  v_message text := nullif(btrim(p_message), '');
begin
  select * into v_shop from public.business_profiles
  where business_profiles.id = p_business_id for update;
  if not found then
    raise exception 'This business was not found' using detail = 'NOT_FOUND';
  end if;

  if p_decision = 'approve' then
    if v_shop.approval_status = 'approved' then
      return public.business_dossier(p_business_id);
    end if;
    update public.business_profiles
    set approval_status = 'approved', approved_by = v_admin_id, approved_at = now(),
      rejection_reason = null, informed_at = null, updated_at = now()
    where business_profiles.id = p_business_id;
    update public.business_documents set flagged_issue = null
    where business_documents.business_id = p_business_id
      and business_documents.flagged_issue is not null;
  elsif p_decision = 'inform' then
    if v_shop.approval_status not in ('pending', 'rejected') then
      raise exception 'This business is already approved' using detail = 'ALREADY_APPROVED';
    end if;
    if v_message is null or length(v_message) not between 8 and 500 then
      raise exception 'Write a short message about what needs to be fixed'
        using detail = 'INVALID_MESSAGE';
    end if;
    update public.business_profiles
    set approval_status = 'rejected', approved_by = null, approved_at = null,
      rejection_reason = v_message, informed_at = now(), updated_at = now()
    where business_profiles.id = p_business_id;
    update public.business_documents
    set flagged_issue = case
      when business_documents.id = any (coalesce(p_document_ids, '{}')) then v_message
    end
    where business_documents.business_id = p_business_id;
    -- A change of status sends its own message.
    if v_shop.approval_status = 'rejected' then
      insert into public.notifications (user_id, title, message, type, metadata)
      values (
        v_shop.user_id, 'Message from FreshCart Admin', v_message, 'admin_message',
        jsonb_build_object('business_profile_id', p_business_id, 'decision', 'rejected')
      );
    end if;
  elsif p_decision = 'reopen' then
    update public.business_profiles
    set approval_status = 'pending', approved_by = null, approved_at = null,
      rejection_reason = null, informed_at = null, updated_at = now()
    where business_profiles.id = p_business_id;
  else
    raise exception 'Choose what to do with this business' using detail = 'INVALID_DECISION';
  end if;
  return public.business_dossier(p_business_id);
end;
$$;

-- The owner's own shop, locked against changes by the admin at the same time.
create or replace function public.lock_my_business()
returns public.business_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shop public.business_profiles;
begin
  select * into v_shop from public.business_profiles
  where business_profiles.user_id = auth.uid() for update;
  if not found then
    raise exception 'This account has no shop yet' using detail = 'NOT_A_BUSINESS';
  end if;
  return v_shop;
end;
$$;

-- p_details has the boxes of the form. What the admin checked stays as it is once the shop is
-- open. p_submit sends the shop to the admin again.
create or replace function public.save_my_business(
  p_details jsonb, p_reply text default null, p_submit boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.business_profiles := public.lock_my_business();
  v_new public.business_profiles;
  v_reply text := nullif(btrim(p_reply), '');
begin
  select
    btrim(coalesce(details.business_name, '')), btrim(coalesce(details.business_type, '')),
    btrim(coalesce(details.contact_name, '')), btrim(coalesce(details.contact_phone, '')),
    nullif(lower(btrim(details.contact_email)), ''),
    nullif(upper(btrim(details.license_number)), ''), nullif(upper(btrim(details.gstin)), ''),
    nullif(btrim(details.fssai_number), ''), nullif(btrim(details.district), ''),
    nullif(btrim(details.taluk), ''), nullif(btrim(details.village), ''),
    btrim(coalesce(details.address, ''))
  into
    v_new.business_name, v_new.business_type, v_new.contact_name, v_new.contact_phone,
    v_new.contact_email, v_new.license_number, v_new.gstin, v_new.fssai_number, v_new.district,
    v_new.taluk, v_new.village, v_new.address
  from jsonb_to_record(p_details) as details (
    business_name text, business_type text, contact_name text, contact_phone text,
    contact_email text, license_number text, gstin text, fssai_number text, district text,
    taluk text, village text, address text
  );

  if length(v_new.business_name) not between 2 and 100 then
    raise exception 'Enter your business name' using detail = 'INVALID_NAME';
  end if;
  if v_new.business_type not in ('Retailer', 'Wholesaler', 'Distributor', 'Manufacturer') then
    raise exception 'Choose what kind of business you have' using detail = 'INVALID_TYPE';
  end if;
  if length(v_new.contact_name) not between 2 and 100 then
    raise exception 'Enter the owner''s name' using detail = 'INVALID_NAME';
  end if;
  if v_new.contact_phone !~ '^[0-9]{10}$' then
    raise exception 'Enter a 10-digit phone number' using detail = 'INVALID_PHONE';
  end if;
  if v_new.contact_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(v_new.contact_email) > 200 then
    raise exception 'That email address is not right' using detail = 'INVALID_EMAIL';
  end if;
  if length(v_new.address) not between 5 and 300 then
    raise exception 'Enter your business address' using detail = 'INVALID_ADDRESS';
  end if;
  if v_new.gstin is distinct from upper(v_old.gstin)
    and v_new.gstin !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]{3}$' then
    raise exception 'This GST number is not right. It has 15 letters and numbers.'
      using detail = 'INVALID_GSTIN';
  end if;
  if v_new.fssai_number is distinct from v_old.fssai_number
    and v_new.fssai_number !~ '^[0-9]{14}$' then
    raise exception 'An FSSAI license number has 14 digits' using detail = 'INVALID_FSSAI';
  end if;
  if greatest(
    length(v_new.license_number), length(v_new.district), length(v_new.taluk),
    length(v_new.village)
  ) > 100 or length(v_reply) > 500 then
    raise exception 'One of the texts is too long' using detail = 'TOO_LONG';
  end if;

  if v_old.approval_status = 'approved' then
    if p_submit then
      raise exception 'Your shop is already approved' using detail = 'ALREADY_APPROVED';
    end if;
    if v_new.business_name is distinct from btrim(v_old.business_name)
      or lower(v_new.business_type) is distinct from lower(btrim(v_old.business_type))
      or v_new.license_number is distinct from nullif(upper(btrim(v_old.license_number)), '')
      or v_new.gstin is distinct from nullif(upper(btrim(v_old.gstin)), '') then
      raise exception 'FreshCart checked the name, type, licence and GST number. Ask the admin to change them.'
        using detail = 'LOCKED';
    end if;
  elsif p_submit and not exists (
    select 1 from public.business_documents where business_documents.business_id = v_old.id
  ) then
    raise exception 'Add a photo of your licence first' using detail = 'NO_DOCUMENT';
  elsif p_submit and v_reply is null and exists (
    select 1 from public.business_documents
    where business_documents.business_id = v_old.id and business_documents.flagged_issue is not null
  ) then
    raise exception 'Upload the marked photos again, or write a message to the admin'
      using detail = 'STILL_FLAGGED';
  end if;

  update public.business_profiles
  set business_name = v_new.business_name, business_type = v_new.business_type,
    contact_name = v_new.contact_name, contact_phone = v_new.contact_phone,
    contact_email = v_new.contact_email, license_number = v_new.license_number,
    gstin = v_new.gstin, fssai_number = v_new.fssai_number, district = v_new.district,
    taluk = v_new.taluk, village = v_new.village, address = v_new.address,
    applicant_reply = v_reply, updated_at = now()
  where business_profiles.id = v_old.id;
  if p_submit then
    update public.business_profiles
    set approval_status = 'pending', rejection_reason = null, informed_at = null,
      submitted_at = now(),
      reupload_count = reupload_count + (v_old.approval_status = 'rejected')::integer
    where business_profiles.id = v_old.id;
  end if;
  return public.business_dossier(v_old.id);
end;
$$;

-- The file is uploaded already, into the owner's own folder. p_replace is the photo it is for.
create or replace function public.add_business_document(
  p_path text, p_label text, p_category text, p_replace uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shop public.business_profiles := public.lock_my_business();
begin
  if p_path is null or left(p_path, 37) <> auth.uid()::text || '/' then
    raise exception 'The photo could not be saved. Try again.' using detail = 'INVALID_PATH';
  end if;
  if p_replace is not null then
    if v_shop.approval_status = 'approved' then
      raise exception 'These photos are already checked. Add a new one instead.'
        using detail = 'LOCKED';
    end if;
    update public.business_documents
    set path = p_path, flagged_issue = null, uploaded_at = now()
    where business_documents.id = p_replace and business_documents.business_id = v_shop.id;
    if not found then
      raise exception 'This photo was not found. Refresh the page.' using detail = 'NOT_FOUND';
    end if;
  else
    if (
      select count(*) from public.business_documents
      where business_documents.business_id = v_shop.id
    ) >= 10 then
      raise exception 'You can add up to 10 photos' using detail = 'TOO_MANY';
    end if;
    insert into public.business_documents (business_id, label, category, path)
    values (
      v_shop.id, coalesce(nullif(left(btrim(p_label), 60), ''), p_category), p_category, p_path
    )
    on conflict (business_id, path) do nothing;
  end if;
  return public.business_dossier(v_shop.id);
end;
$$;

create or replace function public.remove_business_document(p_document_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shop public.business_profiles := public.lock_my_business();
begin
  if v_shop.approval_status = 'approved' then
    raise exception 'These photos are already checked and stay with your shop'
      using detail = 'LOCKED';
  end if;
  if (
    select count(*) from public.business_documents
    where business_documents.business_id = v_shop.id
  ) <= 1 then
    raise exception 'Keep at least one photo' using detail = 'LAST_DOCUMENT';
  end if;
  delete from public.business_documents
  where business_documents.id = p_document_id and business_documents.business_id = v_shop.id;
  return public.business_dossier(v_shop.id);
end;
$$;

-- Used when a shop signs up: its licence is the first of its documents.
create or replace function public.set_business_license_path(p_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid;
begin
  if p_path is null or left(p_path, 37) <> auth.uid()::text || '/' then
    raise exception 'The licence could not be saved. Try again.' using detail = 'INVALID_PATH';
  end if;
  update public.business_profiles
  set license_document_path = p_path, updated_at = now()
  where business_profiles.user_id = auth.uid()
  returning business_profiles.id into v_business_id;
  if v_business_id is not null then
    insert into public.business_documents (business_id, label, category, path)
    values (v_business_id, 'Business licence', 'Trade License', p_path)
    on conflict (business_id, path) do nothing;
  end if;
end;
$$;

-- An open shop could change what the admin had checked by writing to the table itself.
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
  elsif new.approval_status = 'approved' and (
      new.business_name, new.business_type, new.license_number, new.gstin,
      new.license_document_path
    ) is distinct from (
      old.business_name, old.business_type, old.license_number, old.gstin,
      old.license_document_path
    ) then
    raise exception 'Ask the admin to change what was checked' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- The customer's profile.
alter table public.profiles add column if not exists username text;
alter table public.profiles add column if not exists avatar_path text;
alter table public.profiles drop constraint if exists profiles_username_check;
alter table public.profiles
  add constraint profiles_username_check check (username ~ '^[a-z0-9_.]{3,30}$');
create unique index if not exists profiles_username_key on public.profiles (username);
grant select (username, avatar_path) on public.profiles to authenticated;

alter table public.customer_addresses add column if not exists city text not null default '';
alter table public.customer_addresses add column if not exists pin_note text not null default '';
alter table public.customer_addresses drop constraint if exists customer_addresses_city_check;
alter table public.customer_addresses
  add constraint customer_addresses_city_check check (length(city) <= 100);
alter table public.customer_addresses drop constraint if exists customer_addresses_note_check;
alter table public.customer_addresses
  add constraint customer_addresses_note_check check (length(pin_note) <= 100);
grant select (city, pin_note), insert (city, pin_note),
  update (label, recipient, phone, line, landmark, pincode, city, pin_note)
  on public.customer_addresses to authenticated;

create or replace function public.save_my_profile(
  p_username text, p_full_name text, p_phone text, p_avatar_path text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text := nullif(lower(btrim(p_username)), '');
  v_name text := btrim(coalesce(p_full_name, ''));
  v_avatar text := nullif(btrim(p_avatar_path), '');
begin
  if v_username !~ '^[a-z0-9_.]{3,30}$' then
    raise exception 'A username has 3 to 30 letters, numbers, dots or _'
      using detail = 'INVALID_USERNAME';
  end if;
  if length(v_name) not between 2 and 100 then
    raise exception 'Enter your name' using detail = 'INVALID_NAME';
  end if;
  if coalesce(p_phone, '') !~ '^[0-9]{10}$' then
    raise exception 'Enter a 10-digit phone number' using detail = 'INVALID_PHONE';
  end if;
  if v_avatar is not null and left(v_avatar, 37) <> auth.uid()::text || '/' then
    raise exception 'The photo could not be saved. Try again.' using detail = 'INVALID_PATH';
  end if;
  update public.profiles
  set username = v_username, full_name = v_name, phone = p_phone, avatar_path = v_avatar,
    updated_at = now()
  where profiles.auth_user_id = auth.uid();
  if not found then
    raise exception 'Sign in again to save your profile' using detail = 'NOT_SIGNED_IN';
  end if;
exception when unique_violation then
  raise exception 'This username is taken. Choose another.' using detail = 'USERNAME_TAKEN';
end;
$$;

-- Only the person can see their own photo.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-photos', 'profile-photos', false, 4194304,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;
drop policy if exists "People manage their own profile photo" on storage.objects;
create policy "People manage their own profile photo"
  on storage.objects for all to authenticated
  using (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

revoke execute on function public.can_buy_from(uuid) from public, anon, authenticated;
revoke execute on function public.require_admin() from public, anon, authenticated;
revoke execute on function public.business_dossier(uuid) from public, anon, authenticated;
revoke execute on function public.lock_my_business() from public, anon, authenticated;
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.get_my_business() from public, anon;
revoke execute on function public.admin_list_businesses() from public, anon;
revoke execute on function public.admin_decide_business(uuid, text, text, uuid[])
  from public, anon;
revoke execute on function public.save_my_business(jsonb, text, boolean) from public, anon;
revoke execute on function public.add_business_document(text, text, text, uuid)
  from public, anon;
revoke execute on function public.remove_business_document(uuid) from public, anon;
revoke execute on function public.set_business_license_path(text) from public, anon;
revoke execute on function public.save_my_profile(text, text, text, text) from public, anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.get_my_business() to authenticated;
grant execute on function public.admin_list_businesses() to authenticated;
grant execute on function public.admin_decide_business(uuid, text, text, uuid[]) to authenticated;
grant execute on function public.save_my_business(jsonb, text, boolean) to authenticated;
grant execute on function public.add_business_document(text, text, text, uuid) to authenticated;
grant execute on function public.remove_business_document(uuid) to authenticated;
grant execute on function public.set_business_license_path(text) to authenticated;
grant execute on function public.save_my_profile(text, text, text, text) to authenticated;

commit;

notify pgrst, 'reload schema';
