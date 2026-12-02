-- Public bucket for shop update banners; writes limited to the owner's folder (<business_id>/...).
insert into storage.buckets (id, name, public)
values ('shop-updates', 'shop-updates', true)
on conflict (id) do update set public = true;

drop policy if exists "shop_updates_images_public_read" on storage.objects;
create policy "shop_updates_images_public_read" on storage.objects
  for select using (bucket_id = 'shop-updates');

drop policy if exists "shop_updates_images_owner_insert" on storage.objects;
create policy "shop_updates_images_owner_insert" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'shop-updates' and exists (
      select 1 from public.business_profiles bp
      join public.profiles p on p.id = bp.user_id
      where p.auth_user_id = auth.uid()
        and bp.approval_status = 'approved'
        and bp.id::text = (storage.foldername(name))[1]
    )
  );

drop policy if exists "shop_updates_images_owner_delete" on storage.objects;
create policy "shop_updates_images_owner_delete" on storage.objects
  for delete to authenticated using (
    bucket_id = 'shop-updates' and exists (
      select 1 from public.business_profiles bp
      join public.profiles p on p.id = bp.user_id
      where p.auth_user_id = auth.uid()
        and bp.id::text = (storage.foldername(name))[1]
    )
  );
