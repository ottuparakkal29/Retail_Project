import { useEffect, useMemo, useState } from 'react';

import { prepareImage } from '@/inventory/utils/image';
import type { StockChange } from '@/inventory/api';

import type { Fulfillment, Order } from './orders';
import { supabase } from './supabase';

export type ReturnKind = 'refund' | 'replace';
export type ReturnStatus =
  'requested' | 'approved' | 'collected' | 'completed' | 'rejected' | 'cancelled';
export type ReturnReason =
  'damaged' | 'expired' | 'wrong_item' | 'missing' | 'quality' | 'changed_mind';
export type RefundTo = 'cash' | 'upi';

/** Must match is_shop_fault and request_order_return in the database. */
export const RETURN_REASONS: {
  id: ReturnReason;
  label: string;
  isShopFault: boolean;
  needsPhoto: boolean;
}[] = [
  { id: 'damaged', label: 'Damaged', isShopFault: true, needsPhoto: true },
  { id: 'expired', label: 'Expired', isShopFault: true, needsPhoto: true },
  { id: 'wrong_item', label: 'Wrong item', isShopFault: true, needsPhoto: true },
  { id: 'missing', label: 'Item missing', isShopFault: true, needsPhoto: false },
  { id: 'quality', label: 'Not good quality', isShopFault: false, needsPhoto: false },
  { id: 'changed_mind', label: 'Not needed', isShopFault: false, needsPhoto: false },
];
export const reasonOf = (id: ReturnReason) => RETURN_REASONS.find((reason) => reason.id === id)!;

export interface ReturnItem {
  order_item_id: string;
  variant_id: string | null;
  name: string;
  label: string;
  quantity: number;
}

interface OrderReturn {
  id: string;
  return_number: string;
  order_id: string;
  order_number: string;
  fulfillment_type: Fulfillment;
  kind: ReturnKind;
  status: ReturnStatus;
  reason: ReturnReason;
  note: string | null;
  items: ReturnItem[];
  photos: string[];
  refund_to: RefundTo;
  upi_id: string | null;
  /** From the shop. */
  message: string | null;
  step_times: Partial<Record<ReturnStatus, string>>;
  /** Who comes for it. */
  staff_name: string | null;
  /** What was given back, or would be now. null for a replacement. */
  amount: number | null;
  /** Delivery and handling; already part of the amount. */
  charges: number | null;
  refund_number: string | null;
  paid_by: RefundTo | null;
}

export interface MyReturn extends OrderReturn {
  shop_name: string;
  /** Read out when the item is taken or exchanged. Only while that is still to come. */
  code: string | null;
}

export interface MyReturns {
  /** Newest first. */
  returns: MyReturn[];
  /** Until when an order can be returned. Orders that cannot are missing. */
  until: Record<string, string>;
}

export interface ShopReturn extends OrderReturn {
  staff_id: string | null;
  /** null until the shop has said what happened to the old item. */
  is_restocked: boolean | null;
  customer_name: string | null;
  customer_phone: string | null;
  address: string | null;
  /** There is enough in stock for the replacement that was asked. */
  can_replace: boolean;
}

export interface ShopReturns {
  /** How long customers can ask; 0 when the shop takes nothing back. */
  days: number;
  returns: ShopReturn[];
}

/** Something to do for the shop. */
export const isOpenReturn = ({ kind, status, is_restocked }: ShopReturn) =>
  status === 'requested' ||
  status === 'approved' ||
  status === 'collected' ||
  (kind === 'replace' && status === 'completed' && is_restocked === null);

export const countItems = (items: ReturnItem[]) =>
  items.reduce((sum, item) => sum + item.quantity, 0);

export interface ReturnStep {
  status: ReturnStatus;
  label: string;
}

/** The steps from asking to the end. A missing item is never taken. */
export function returnSteps({
  kind,
  status,
  reason,
  fulfillment_type,
  step_times,
}: Pick<
  OrderReturn,
  'kind' | 'status' | 'reason' | 'fulfillment_type' | 'step_times'
>): ReturnStep[] {
  const skipsTaking =
    status === 'completed' ? !step_times.collected : reason === 'missing' && status !== 'collected';
  return [
    { status: 'requested', label: 'Requested' },
    { status: 'approved', label: 'Accepted' },
    ...(kind === 'refund' && !skipsTaking
      ? [
          {
            status: 'collected' as const,
            label: fulfillment_type === 'pickup' ? 'Item at shop' : 'Item taken',
          },
        ]
      : []),
    { status: 'completed', label: kind === 'refund' ? 'Money back' : 'Replaced' },
  ];
}

/** What the customer reads. */
export function customerReturnStatus(
  item: MyReturn,
  formatAmount: (amount: number) => string
): { label: string; detail: string } {
  const { kind, status, shop_name: shop, staff_name: person, reason } = item;
  const amount = formatAmount(item.amount ?? 0);
  switch (status) {
    case 'requested':
      return { label: 'Waiting for the shop', detail: `${shop} checks your request.` };
    case 'approved': {
      const label = 'Accepted';
      if (reason === 'missing' && kind === 'refund')
        return { label, detail: `${shop} gives you ${amount} back.` };
      if (item.fulfillment_type === 'pickup')
        return {
          label,
          detail:
            kind === 'refund'
              ? `Bring the item to ${shop} to get your money.`
              : `Go to ${shop} to get the new item${reason === 'missing' ? '' : ' for the old one'}.`,
        };
      const who = person ?? shop;
      if (kind === 'refund') return { label, detail: `${who} comes to take the item.` };
      return {
        label,
        detail: `${who} brings the new item${reason === 'missing' ? '' : ' and takes the old one'}.`,
      };
    }
    case 'collected':
      return {
        label: item.fulfillment_type === 'pickup' ? 'Item at shop' : 'Item taken',
        detail: `${shop} checks it and gives you ${amount} back.`,
      };
    case 'completed':
      return kind === 'refund'
        ? {
            label: 'Money given back',
            detail: `${amount} ${item.paid_by === 'upi' ? 'by UPI' : 'in cash'}.`,
          }
        : { label: 'Replaced', detail: 'You have your new item.' };
    case 'rejected':
      return { label: 'Not accepted', detail: `${shop}: ${item.message ?? 'no reason given'}` };
    case 'cancelled':
      return { label: 'Cancelled', detail: 'You cancelled this request.' };
  }
}

const COUNTED = (item: { status: ReturnStatus }) =>
  item.status !== 'rejected' && item.status !== 'cancelled';

/** How many of each order item were not asked back yet. */
export function unitsLeft(order: Order, returns: OrderReturn[]): Map<string, number> {
  const asked = returns
    .filter((item) => item.order_id === order.id && COUNTED(item))
    .flatMap((item) => item.items);
  return new Map(
    order.order_items.map(({ id, quantity }) => [
      id,
      Math.floor(quantity) - countItems(asked.filter(({ order_item_id }) => order_item_id === id)),
    ])
  );
}

/**
 * What the customer gets back for these quantities by order item id, if every request before this
 * one is paid too. In paise, so it rounds the same way as order_refund_quote in the database.
 */
export function returnAmount(
  order: Order,
  returns: OrderReturn[],
  quantities: Record<string, number>,
  reason: ReturnReason | null
): { amount: number; charges: number } {
  const refunds = returns.filter(
    (item) => item.order_id === order.id && item.kind === 'refund' && COUNTED(item)
  );
  const paise = (rupees: number) => Math.round(rupees * 100);
  const coupon = Math.min(order.discount_amount, order.subtotal);
  let amount = 0;
  let before = 0;
  let isAll = true;
  for (const item of order.order_items) {
    const share = order.subtotal > 0 ? (coupon * item.total_price) / order.subtotal : 0;
    const paid = paise(item.total_price - share);
    const upTo = (units: number) => Math.round((paid * units) / item.quantity);
    const returned = countItems(
      refunds.flatMap((back) => back.items).filter(({ order_item_id }) => order_item_id === item.id)
    );
    const now = quantities[item.id] ?? 0;
    amount += upTo(returned + now) - upTo(returned);
    before += upTo(returned);
    if (returned + now < item.quantity) isAll = false;
  }
  if (isAll) amount = paise(order.subtotal - coupon) - before;
  const isFault =
    !!reason &&
    reasonOf(reason).isShopFault &&
    refunds.every((back) => reasonOf(back.reason).isShopFault);
  const charges = isAll && isFault ? order.delivery_charge + order.handling_fee : 0;
  return { amount: (amount + paise(charges)) / 100, charges };
}

/** For a payment app: opens it with the name and the amount filled in. */
export const upiLink = (upiId: string, name: string, amount: number, note: string) =>
  `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(name)}` +
  `&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}`;

async function call<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data as T;
}

// For the customer -------------------------------------------------------------------------------

export const loadMyReturns = () => call<MyReturns>('get_my_returns');
export const cancelReturn = (id: string) => call<void>('cancel_order_return', { p_id: id });

const FOLDER = 'return-photos';
const PHOTO_SIDE = 1400;
const LINK_SECONDS = 3600;
export const MAX_RETURN_PHOTOS = 3;

/** Only the customer and the shop of the return can open it. */
export async function uploadReturnPhoto(file: File): Promise<string> {
  const photo = await prepareImage(file, PHOTO_SIDE);
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('Sign in again to send this.');
  const path = `${data.session.user.id}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage
    .from(FOLDER)
    .upload(path, photo, { contentType: 'image/jpeg' });
  if (error) throw error;
  return path;
}

export interface ReturnRequest {
  /** The same for every try, so it is asked only once. */
  id: string;
  orderId: string;
  kind: ReturnKind;
  reason: ReturnReason;
  note: string;
  /** By order item id. */
  quantities: Record<string, number>;
  photos: string[];
  refundTo: RefundTo;
  upiId: string;
}

export const requestReturn = (request: ReturnRequest) =>
  call<void>('request_order_return', {
    p_id: request.id,
    p_order_id: request.orderId,
    p_kind: request.kind,
    p_reason: request.reason,
    p_note: request.note,
    p_items: Object.entries(request.quantities)
      .filter(([, quantity]) => quantity > 0)
      .map(([id, quantity]) => ({ order_item_id: id, quantity })),
    p_photos: request.photos,
    p_refund_to: request.refundTo,
    p_upi_id: request.upiId,
  });

// For the shop -----------------------------------------------------------------------------------

/** null when the account has no shop. */
export const loadShopReturns = () => call<ShopReturns | null>('get_shop_returns');
export const setReturnDays = (days: number) => call<void>('set_return_days', { p_days: days });

/** Accepts or refuses it. A replacement can be accepted as money back instead. */
export const decideReturn = (id: string, accept: boolean, kind: ReturnKind, message = '') =>
  call<StockChange[]>('decide_order_return', {
    p_id: id,
    p_approve: accept,
    p_kind: kind,
    p_message: message,
  });
export const assignReturn = (id: string, staffId: string | null) =>
  call<void>('assign_order_return', { p_id: id, p_staff_id: staffId });
export const refundReturn = (id: string, amount: number, paidBy: RefundTo, isRestocked: boolean) =>
  call<StockChange[]>('refund_order_return', {
    p_id: id,
    p_amount: amount,
    p_payment_method: paidBy,
    p_is_restocked: isRestocked,
  });
export const settleOldItem = (id: string, isRestocked: boolean) =>
  call<StockChange[]>('settle_replaced_items', { p_id: id, p_is_restocked: isRestocked });

/** For the shop and the deliveryman. Resolves to an error message, or null when it is done. */
export async function collectReturn(id: string, code: string): Promise<string | null> {
  const result = await call<{ success: boolean; message?: string }>('collect_order_return', {
    p_id: id,
    p_code: code,
  });
  return result.success ? null : (result.message ?? 'It was not saved. Try again.');
}

/** Links to the customers' photos, by their path. They work for an hour. */
export function useReturnPhotos(paths: string[]): Map<string, string> {
  const [links, setLinks] = useState<Map<string, string>>(() => new Map());
  const wanted = useMemo(() => paths.filter((path) => !links.has(path)).join('\n'), [paths, links]);
  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    supabase.storage
      .from(FOLDER)
      .createSignedUrls(wanted.split('\n'), LINK_SECONDS)
      .then(({ data }) => {
        const loaded = (data ?? []).flatMap(({ path, signedUrl }) =>
          path && signedUrl ? [[path, signedUrl] as const] : []
        );
        // Nothing new would ask again and again.
        if (cancelled || loaded.length === 0) return;
        setLinks((prev) => new Map([...prev, ...loaded]));
      });
    return () => {
      cancelled = true;
    };
  }, [wanted]);
  return links;
}

// For the deliveryman ----------------------------------------------------------------------------

export interface ReturnJob {
  id: string;
  staff_id: string;
  return_number: string;
  order_number: string;
  kind: ReturnKind;
  reason: ReturnReason;
  is_done: boolean;
  done_at: string | null;
  customer_name: string | null;
  /** Only until it is done. */
  customer_phone: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  items: ReturnItem[];
}
