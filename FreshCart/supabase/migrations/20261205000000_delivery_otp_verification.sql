-- Lets an assigned delivery person complete an order through verify_delivery_otp.
--
-- Fixes "You are not allowed to change this order": the order update trigger only allowed the
-- customer or the shop, so a delivery person's status change was rejected. The trigger now
-- skips its checks only while verify_delivery_otp (below) has set a transaction-local flag.
-- Safe to run more than once.

create or replace function public.enforce_order_update_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_is_customer boolean := false;
  v_is_business boolean := false;
  v_item_count integer;
  v_item_total numeric;
begin
  new.updated_at := now();

  if v_user_id is null then
    return new;
  end if;

  if new.status is not distinct from old.status
    and new.payment_status is not distinct from old.payment_status
    and new.rejection_reason is not distinct from old.rejection_reason then
    return new;
  end if;

  -- Set only by verify_delivery_otp after it has checked the 4-digit code.
  if current_setting('app.delivery_otp_verified', true) = old.id::text then
    return new;
  end if;

  select exists (
    select 1
    from public.profiles
    where profiles.id = old.customer_id
      and profiles.auth_user_id = v_user_id
  ) into v_is_customer;

  select exists (
    select 1
    from public.profiles
    join public.business_profiles on business_profiles.user_id = profiles.id
    where profiles.auth_user_id = v_user_id
      and profiles.role = 'business'
      and business_profiles.approval_status = 'approved'
      and business_profiles.id = old.business_id
  ) into v_is_business;

  if v_is_business then
    if not (
      (old.status = 'pending' and new.status in ('accepted', 'rejected'))
      or (old.status = 'accepted' and new.status = 'preparing')
      or (
        old.status = 'preparing'
        and new.status = case old.fulfillment_type
          when 'pickup' then 'ready_for_pickup'
          else 'out_for_delivery'
        end
      )
      or (old.status in ('ready_for_pickup', 'out_for_delivery') and new.status = 'delivered')
    ) then
      raise exception 'An order cannot move from % to %', old.status, new.status
        using detail = 'ORDER_INVALID_TRANSITION';
    end if;

    if new.status = 'rejected' then
      if nullif(btrim(new.rejection_reason), '') is null then
        raise exception 'A reason is required to reject an order'
          using detail = 'ORDER_REJECTION_REASON_REQUIRED';
      end if;
      new.rejection_reason := btrim(new.rejection_reason);
      new.payment_status := old.payment_status;
    elsif new.status = 'delivered' then
      new.payment_status := 'paid';
      new.rejection_reason := old.rejection_reason;
    else
      new.payment_status := old.payment_status;
      new.rejection_reason := old.rejection_reason;
    end if;

    if new.status = 'accepted' then
      select count(*), coalesce(sum(order_items.total_price), 0)
      into v_item_count, v_item_total
      from public.order_items
      where order_items.order_id = old.id;

      if v_item_count = 0 then
        raise exception 'This order has no items yet' using detail = 'ORDER_HAS_NO_ITEMS';
      end if;
      if v_item_total <> old.subtotal or old.subtotal + old.delivery_charge <> old.total_amount then
        raise exception 'The order total does not match its items'
          using detail = 'ORDER_TOTAL_MISMATCH';
      end if;
    end if;
  elsif v_is_customer then
    if not (old.status = 'pending' and new.status = 'cancelled') then
      raise exception 'Only a pending order can be cancelled'
        using detail = 'ORDER_NOT_CANCELLABLE';
    end if;
    new.payment_status := old.payment_status;
    new.rejection_reason := old.rejection_reason;
  else
    raise exception 'You are not allowed to change this order' using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke execute on function public.enforce_order_update_rules()
  from public, anon, authenticated;

-- Marks an order delivered when the assigned delivery person enters the customer's 4-digit code.
drop function if exists public.verify_delivery_otp(uuid, text);
create function public.verify_delivery_otp(p_order_id uuid, p_otp text)
returns table (success boolean, message text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
begin
  if auth.uid() is null then
    return query select false, 'Please sign in to confirm a delivery.';
    return;
  end if;

  select orders.id, orders.status::text as status, orders.delivery_otp, orders.delivery_staff_id
  into v_order
  from public.orders
  where orders.id = p_order_id
    and exists (
      select 1
      from public.delivery_staff
      where delivery_staff.id = orders.delivery_staff_id
        and delivery_staff.user_id = auth.uid()
        and delivery_staff.is_active
    );

  if not found then
    return query select false, 'This order is not assigned to you.';
    return;
  end if;

  if v_order.status = 'delivered' then
    return query select false, 'This order is already delivered.';
    return;
  end if;

  if v_order.status <> 'out_for_delivery' then
    return query select false, 'This order is not out for delivery yet.';
    return;
  end if;

  if v_order.delivery_otp is null or btrim(p_otp) is distinct from v_order.delivery_otp then
    return query select false, 'Incorrect 4-digit code. Please check with the customer and try again.';
    return;
  end if;

  perform set_config('app.delivery_otp_verified', p_order_id::text, true);
  update public.orders
  set status = 'delivered',
      payment_status = 'paid',
      otp_verified_at = now()
  where orders.id = p_order_id;
  perform set_config('app.delivery_otp_verified', '', true);

  return query select true, 'Delivery confirmed. Order marked as delivered.';
end;
$$;

revoke execute on function public.verify_delivery_otp(uuid, text) from public, anon;
grant execute on function public.verify_delivery_otp(uuid, text) to authenticated;
