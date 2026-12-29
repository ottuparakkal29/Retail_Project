import type { Place } from './delivery';
import { supabase } from './supabase';

export type OrderStatus =
  | 'pending'
  | 'accepted'
  | 'preparing'
  | 'ready_for_pickup'
  | 'out_for_delivery'
  | 'delivered'
  | 'rejected'
  | 'cancelled';

export type Fulfillment = 'delivery' | 'pickup';

export type DeliverySlot = 'express' | 'standard' | 'morning';

export const DELIVERY_SLOTS: {
  id: DeliverySlot;
  title: string;
  subtitle: string;
  eta: string;
}[] = [
  {
    id: 'express',
    title: 'Express Delivery',
    subtitle: 'Packed fresh right now · Direct rider dispatch',
    eta: '20–25 mins',
  },
  {
    id: 'standard',
    title: 'Standard Batch',
    subtitle: 'Arrives in our next neighbourhood drop window',
    eta: '45–60 mins',
  },
  {
    id: 'morning',
    title: 'Morning Harvest Slot',
    subtitle: 'Tomorrow · 7:00 AM – 8:30 AM fresh pick',
    eta: 'Tomorrow 7 AM',
  },
];

export interface Coupon {
  code: string;
  label: string;
  discount: number;
  free_delivery: boolean;
  min_subtotal: number;
}

export interface OrderItem {
  id: string;
  /** Missing on orders from before pack sizes. */
  variant_id?: string | null;
  product_name: string;
  variant_label: string | null;
  quantity: number;
  total_price: number;
  /** The usual price of one, when it was sold at a bulk price. */
  standard_unit_price?: number | null;
  /** Missing on orders from before GST was recorded. */
  gst_rate?: number | null;
  hsn_code?: string | null;
  /** For example "2 cartons of 50", on an order from a manufacturer. */
  bulk_note?: string | null;
}

export interface Order {
  id: string;
  order_number: string;
  status: OrderStatus;
  fulfillment_type: Fulfillment;
  subtotal: number;
  delivery_charge: number;
  handling_fee: number;
  tip_amount: number;
  discount_amount: number;
  coupon_code: string | null;
  delivery_slot: DeliverySlot | null;
  total_amount: number;
  customer_name: string | null;
  customer_phone: string | null;
  delivery_address: string | null;
  customer_notes: string | null;
  rejection_reason: string | null;
  /** Loaded for the customer only, who reads it out at the door. */
  delivery_otp?: string | null;
  /** Who brings it; null when the shop does it itself. */
  delivery_staff_id?: string | null;
  picked_up_at?: string | null;
  created_at: string;
  updated_at: string;
  /** When it reached each step. Steps from before this was saved are missing. */
  status_times?: Partial<Record<OrderStatus, string>>;
  business_profiles: { business_name: string; contact_phone: string | null } | null;
  order_items: OrderItem[];
}

export interface OrderRequest {
  items: { variantId: string; quantity: number }[];
  fulfillment: Fulfillment;
  name: string;
  phone: string;
  address: string;
  /** Where the address is on the map, if the customer set it. */
  pin: Place | null;
  notes: string;
  slot: DeliverySlot | null;
  tip: number;
  couponCode: string | null;
  /** What the customer saw; the order is refused if the real total is different. */
  expectedTotal: number;
}

const ORDER_COLUMNS =
  'id, order_number, status, fulfillment_type, subtotal, delivery_charge, handling_fee, ' +
  'tip_amount, discount_amount, coupon_code, delivery_slot, total_amount, ' +
  'customer_name, customer_phone, delivery_address, customer_notes, rejection_reason, ' +
  'created_at, updated_at, delivery_staff_id, picked_up_at, business_profiles(business_name, contact_phone), ' +
  // Everything, so orders still load before the GST columns are added.
  'order_items(*)';

const OPEN_STATUSES: OrderStatus[] = [
  'pending',
  'accepted',
  'preparing',
  'ready_for_pickup',
  'out_for_delivery',
];
const CUSTOMER_LIMIT = 50;
const SHOP_OPEN_LIMIT = 500;
const SHOP_CLOSED_LIMIT = 50;

export const isOpenOrder = (order: Order) => OPEN_STATUSES.includes(order.status);

/** Must match order_delivery_charge in the database. */
export const FREE_DELIVERY_THRESHOLD = 299;
export const DELIVERY_FEE = 25;

export function deliveryCharge(subtotal: number, fulfillment: Fulfillment): number {
  return fulfillment === 'delivery' && subtotal < FREE_DELIVERY_THRESHOLD ? DELIVERY_FEE : 0;
}

/** Must match order_handling_fee in the database. */
const HANDLING_FEE = 5;

export interface Bill {
  subtotal: number;
  discount: number;
  delivery: number;
  handling: number;
  total: number;
  /** The coupon, and delivery that is usually charged but free here. */
  saved: number;
}

/** What the cart costs without a tip, worked out the way place_order does. One order per shop. */
export function cartBill(
  shopSubtotals: number[],
  fulfillment: Fulfillment,
  coupon: Coupon | null
): Bill {
  const bill = { subtotal: 0, discount: 0, delivery: 0, handling: 0, total: 0, saved: 0 };
  let couponUsed = false;
  // The biggest order carries the coupon's discount.
  for (const subtotal of [...shopSubtotals].sort((a, b) => b - a)) {
    const couponHere = !!coupon && subtotal >= coupon.min_subtotal;
    bill.subtotal += subtotal;
    bill.handling += HANDLING_FEE;
    if (!(couponHere && coupon.free_delivery))
      bill.delivery += deliveryCharge(subtotal, fulfillment);
    if (fulfillment === 'delivery') bill.saved += DELIVERY_FEE;
    if (couponHere && !couponUsed) bill.discount += Math.min(coupon.discount, subtotal);
    couponUsed ||= couponHere;
  }
  const total = bill.subtotal - bill.discount + bill.delivery + bill.handling;
  return {
    ...bill,
    total: Math.round(total * 100) / 100,
    saved: bill.saved - bill.delivery + bill.discount,
  };
}

export async function loadCoupons(): Promise<Coupon[]> {
  const { data, error } = await supabase
    .from('coupons')
    .select('code, label, discount, free_delivery, min_subtotal')
    .order('created_at')
    .order('code', { ascending: false });
  if (error) throw error;
  return data;
}

/** Places one order per shop. Sending the same requestId again returns the same orders. */
export async function placeOrder(order: OrderRequest, requestId: string): Promise<string[]> {
  const { data, error } = await supabase.rpc('place_order_with_pin', {
    p_items: order.items.map((item) => ({ variant_id: item.variantId, quantity: item.quantity })),
    p_fulfillment: order.fulfillment,
    p_name: order.name,
    p_phone: order.phone,
    p_address: order.address,
    p_notes: order.notes,
    p_expected_total: order.expectedTotal,
    p_request_id: requestId,
    p_slot: order.slot,
    p_tip: order.tip,
    p_coupon: order.couponCode,
    p_lat: order.pin?.lat ?? null,
    p_lng: order.pin?.lng ?? null,
  });
  if (error) throw error;
  return data;
}

/** The signed-in customer's own orders, newest first. */
export async function loadCustomerOrders(customerId: string): Promise<Order[]> {
  const { data, error } = await supabase
    .from('orders')
    .select(`${ORDER_COLUMNS}, status_times, delivery_otp`)
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false })
    .limit(CUSTOMER_LIMIT);
  if (error) throw error;
  return data as unknown as Order[];
}

export interface ShopOrders {
  /** Every open order and the latest finished ones, newest first. */
  orders: Order[];
  /** All finished orders, including ones too old to be in the list. */
  finishedCount: number;
  /** Finished orders that reached the customer. */
  deliveredCount: number;
}

export async function loadShopOrders(businessId: string): Promise<ShopOrders> {
  const load = (columns: string) => {
    const shopOrders = () =>
      supabase
        .from('orders')
        .select(columns, { count: 'exact' })
        .eq('business_id', businessId)
        .order('created_at', { ascending: false });
    return Promise.all([
      shopOrders().in('status', OPEN_STATUSES).limit(SHOP_OPEN_LIMIT),
      shopOrders().in('status', ['delivered', 'rejected', 'cancelled']).limit(SHOP_CLOSED_LIMIT),
      supabase
        .from('orders')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', businessId)
        .eq('status', 'delivered'),
    ]);
  };
  let results = await load(`${ORDER_COLUMNS}, status_times`);
  // The step times column has not been added to this database yet.
  if (results.some(({ error }) => error?.code === '42703')) results = await load(ORDER_COLUMNS);
  const [open, closed, delivered] = results;
  const error = open.error ?? closed.error ?? delivered.error;
  if (error) throw error;
  const orders = [...(open.data ?? []), ...(closed.data ?? [])] as unknown as Order[];
  return {
    // One steady order, so that a card keeps its place when its order is finished.
    orders: orders.sort(
      (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || (a.id < b.id ? -1 : 1)
    ),
    finishedCount: closed.count ?? 0,
    deliveredCount: delivered.count ?? 0,
  };
}

/** The list with one order moved to its new status, to show before the next load confirms it. */
export function withOrderStatus(
  shopOrders: ShopOrders,
  orderId: string,
  status: OrderStatus,
  reason?: string
): ShopOrders {
  const before = shopOrders.orders.find((order) => order.id === orderId);
  // A live update may already have brought the change.
  if (!before || before.status === status) return shopOrders;
  const now = new Date().toISOString();
  const after: Order = {
    ...before,
    status,
    updated_at: now,
    status_times: { ...before.status_times, [status]: now },
    rejection_reason: status === 'rejected' && reason ? reason : before.rejection_reason,
  };
  const finished = isOpenOrder(before) && !isOpenOrder(after);
  return {
    orders: shopOrders.orders.map((order) => (order === before ? after : order)),
    finishedCount: shopOrders.finishedCount + (finished ? 1 : 0),
    deliveredCount: shopOrders.deliveredCount + (finished && status === 'delivered' ? 1 : 0),
  };
}

/** The database checks who may make this change and that it is the next step. */
export async function setOrderStatus(orderId: string, status: OrderStatus, reason = '') {
  const { error } = await supabase.rpc('set_order_status', {
    p_order_id: orderId,
    p_status: status,
    p_reason: reason,
  });
  if (error) throw error;
}

/** The shop finishes a home delivery with the code the customer reads out. */
export async function confirmDelivery(orderId: string, code: string) {
  const { error } = await supabase.rpc('confirm_delivery', { p_order_id: orderId, p_code: code });
  if (error) throw error;
}

let channelCount = 0;

/**
 * Calls onChange when an order changes, when the live connection starts, and every so often as a
 * backup for networks that block live updates. Returns an unsubscribe.
 */
export function watchOrders(
  column: 'customer_id' | 'business_id',
  id: string,
  onChange: () => void,
  pollMs = 15000
) {
  const sync = () => {
    if (document.visibilityState === 'visible') onChange();
  };
  const channel = supabase
    // A new name each time: the previous channel may still be closing.
    .channel(`orders-${id}-${++channelCount}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'orders', filter: `${column}=eq.${id}` },
      onChange
    )
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') onChange();
    });
  const timer = window.setInterval(sync, pollMs);
  document.addEventListener('visibilitychange', sync);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', sync);
    void supabase.removeChannel(channel);
  };
}

/** What the shop reads. */
export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'New',
  accepted: 'Accepted',
  preparing: 'Preparing',
  ready_for_pickup: 'Ready for pickup',
  out_for_delivery: 'Out for delivery',
  delivered: 'Completed',
  rejected: 'Rejected',
  cancelled: 'Cancelled by customer',
};

/** What the customer reads. The shop has its own wording for the next step. */
export function customerStatus(order: Order): { label: string; detail: string } {
  const shop = order.business_profiles?.business_name ?? 'The shop';
  switch (order.status) {
    case 'pending':
      return { label: 'Waiting for the shop', detail: `${shop} has not accepted it yet.` };
    case 'accepted':
      return { label: 'Accepted', detail: `${shop} has accepted your order.` };
    case 'preparing':
      return { label: 'Being prepared', detail: `${shop} is packing your items.` };
    case 'ready_for_pickup':
      return { label: 'Ready to collect', detail: `Collect it from ${shop}.` };
    case 'out_for_delivery':
      return { label: 'On the way', detail: 'Keep the cash ready for the delivery.' };
    case 'delivered':
      return {
        label: order.fulfillment_type === 'pickup' ? 'Collected' : 'Delivered',
        detail: 'Paid in cash.',
      };
    case 'rejected':
      return {
        label: 'Not accepted',
        detail: `${shop} could not take this order: ${order.rejection_reason ?? 'no reason given'}`,
      };
    case 'cancelled':
      return { label: 'Cancelled', detail: 'You cancelled this order.' };
  }
}

/** What a bulk price saved on an item; 0 without one. */
export const bulkSaving = (item: OrderItem) =>
  item.standard_unit_price
    ? Math.max(
        Math.round((item.standard_unit_price * item.quantity - item.total_price) * 100) / 100,
        0
      )
    : 0;

/** Every charge on top of the items, for a bill. A discount is negative. */
export function orderCharges(
  order: Pick<
    Order,
    'coupon_code' | 'discount_amount' | 'delivery_charge' | 'handling_fee' | 'tip_amount'
  >
): { label: string; amount: number }[] {
  return [
    { label: `Coupon (${order.coupon_code})`, amount: -order.discount_amount },
    { label: 'Delivery', amount: order.delivery_charge },
    { label: 'Handling fee', amount: order.handling_fee },
    { label: 'Rider tip', amount: order.tip_amount },
  ].filter((charge) => charge.amount !== 0);
}

/** When the customer wants it, or null for pickup and older orders. */
export function slotText(order: Order): string | null {
  const slot = DELIVERY_SLOTS.find((s) => s.id === order.delivery_slot);
  if (!slot) return null;
  if (slot.id !== 'morning') return `${slot.title} · ${slot.eta}`;
  const day = new Date(order.created_at);
  day.setDate(day.getDate() + 1);
  const date = day.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return `${slot.title} · ${date}, 7:00–8:30 AM`;
}

export function formatOrderTime(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}
