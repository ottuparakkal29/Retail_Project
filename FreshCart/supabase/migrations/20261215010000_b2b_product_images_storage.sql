-- Public bucket for wholesale product images; writes limited to the supplier's folder (<supplier_id>/...).
insert into storage.buckets (id, name, public)
values ('b2b-products', 'b2b-products', true)
on conflict (id) do update set public = true;

drop policy if exists "b2b_products_images_public_read" on storage.objects;
create policy "b2b_products_images_public_read" on storage.objects
  for select using (bucket_id = 'b2b-products');

drop policy if exists "b2b_products_images_owner_insert" on storage.objects;
create policy "b2b_products_images_owner_insert" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'b2b-products' and exists (
      select 1 from public.b2b_suppliers s
      where s.user_id = auth.uid() and s.id::text = (storage.foldername(name))[1]
    )
  );

drop policy if exists "b2b_products_images_owner_delete" on storage.objects;
create policy "b2b_products_images_owner_delete" on storage.objects
  for delete to authenticated using (
    bucket_id = 'b2b-products' and exists (
      select 1 from public.b2b_suppliers s
      where s.user_id = auth.uid() and s.id::text = (storage.foldername(name))[1]
    )
  );
