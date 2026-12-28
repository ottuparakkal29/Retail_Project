-- Only the delivery person says whether they are online. The shop sees it but cannot change it.

create or replace function public.set_delivery_online(p_staff_id uuid, p_online boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.owns_delivery_staff(p_staff_id) then
    raise exception 'Only the delivery person can change this' using detail = 'NOT_FOUND';
  end if;
  update public.delivery_staff set is_online = coalesce(p_online, true) where id = p_staff_id;
end;
$$;
revoke execute on function public.set_delivery_online(uuid, boolean) from public, anon;
grant execute on function public.set_delivery_online(uuid, boolean) to authenticated;
