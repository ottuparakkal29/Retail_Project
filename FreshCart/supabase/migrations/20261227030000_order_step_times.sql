-- Order step times: each order keeps when it reached each step, for the shop's Orders page.
-- Safe to run more than once. Orders from before this keep an empty list for their earlier steps.
begin;

-- For example {"pending": "2026-12-27T09:00:00+00:00", "accepted": "2026-12-27T09:04:00+00:00"}
alter table public.orders
  add column if not exists status_times jsonb not null default '{}'::jsonb;

create or replace function public.save_order_step_time()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Always worked out here, so a time cannot be sent in.
  if tg_op = 'INSERT' then
    new.status_times := jsonb_build_object(new.status, now());
  elsif new.status is distinct from old.status then
    new.status_times := old.status_times || jsonb_build_object(new.status, now());
  else
    new.status_times := old.status_times;
  end if;
  return new;
end;
$$;
revoke execute on function public.save_order_step_time() from public, anon, authenticated;

-- Runs after orders_enforce_update_rules, which checks the change (triggers run in name order).
drop trigger if exists orders_save_step_time on public.orders;
create trigger orders_save_step_time
  before insert or update on public.orders
  for each row
  execute function public.save_order_step_time();

commit;

notify pgrst, 'reload schema';
