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

export interface OrderItem {
  id: string;
  product_name: string;
  variant_label: string | null;
  quantity: number;
  total_price: number;
}

export interface Order {
  id: string;
  order_number: string;
  status: OrderStatus;
  fulfillment_type: Fulfillment;
  subtotal: number;
  delivery_charge: number;
  total_amount: number;
  customer_name: string | null;
  customer_phone: string | null;
  delivery_address: string | null;
  customer_notes: string | null;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
  business_profiles: { business_name: string; contact_phone: string | null } | null;
  order_items: OrderItem[];
}

export interface OrderRequest {
  items: { variantId: string; quantity: number }[];
  fulfillment: Fulfillment;
  name: string;
  phone: string;
  address: string;
  notes: string;
  /** What the customer saw; the order is refused if the real total is different. */
  expectedTotal: number;
}

const ORDER_COLUMNS =
  'id, order_number, status, fulfillment_type, subtotal, delivery_charge, total_amount, ' +
  'customer_name, customer_phone, delivery_address, customer_notes, rejection_reason, ' +
  'created_at, updated_at, business_profiles(business_name, contact_phone), ' +
  'order_items(id, product_name, variant_label, quantity, total_price)';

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
const DELIVERY_FEE = 25;

export function deliveryCharge(subtotal: number, fulfillment: Fulfillment): number {
  return fulfillment === 'delivery' && subtotal < FREE_DELIVERY_THRESHOLD ? DELIVERY_FEE : 0;
}

/** Places one order per shop. Sending the same requestId again returns the same orders. */
export async function placeOrder(order: OrderRequest, requestId: string): Promise<string[]> {
  const { data, error } = await supabase.rpc('place_order', {
    p_items: order.items.map((item) => ({ variant_id: item.variantId, quantity: item.quantity })),
    p_fulfillment: order.fulfillment,
    p_name: order.name,
    p_phone: order.phone,
    p_address: order.address,
    p_notes: order.notes,
    p_expected_total: order.expectedTotal,
    p_request_id: requestId,
  });
  if (error) throw error;
  return data;
}

/** The signed-in customer's own orders, newest first. */
export async function loadCustomerOrders(customerId: string): Promise<Order[]> {
  const { data, error } = await supabase
    .from('orders')
    .select(ORDER_COLUMNS)
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false })
    .limit(CUSTOMER_LIMIT);
  if (error) throw error;
  return data as unknown as Order[];
}

/** The shop's open orders, and its latest finished ones, newest first. */
export async function loadShopOrders(businessId: string): Promise<Order[]> {
  const shopOrders = () =>
    supabase
      .from('orders')
      .select(ORDER_COLUMNS)
      .eq('business_id', businessId)
      .order('created_at', { ascending: false });
  const [open, closed] = await Promise.all([
    shopOrders().in('status', OPEN_STATUSES).limit(SHOP_OPEN_LIMIT),
    shopOrders().in('status', ['delivered', 'rejected', 'cancelled']).limit(SHOP_CLOSED_LIMIT),
  ]);
  if (open.error) throw open.error;
  if (closed.error) throw closed.error;
  return [...open.data, ...closed.data] as unknown as Order[];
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

export function formatOrderTime(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}
