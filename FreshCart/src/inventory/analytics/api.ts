import { Order, ORDER_STATUS_LABELS, orderCharges, OrderStatus } from '@/lib/orders';
import { supabase } from '@/lib/supabase';

import { fetchAll } from '../api';
import type { BillPayment, Refund, Sale } from '../types/inventory';
import { billNumber, saleItemTotal } from '../utils/bill';
import { round } from '../utils/gst';
import type { PaymentMethod, Transaction, TransactionItem, TransactionStatus } from './types';

type OrderRow = Pick<
  Order,
  | 'id'
  | 'order_number'
  | 'status'
  | 'fulfillment_type'
  | 'subtotal'
  | 'delivery_charge'
  | 'handling_fee'
  | 'tip_amount'
  | 'discount_amount'
  | 'coupon_code'
  | 'total_amount'
  | 'customer_name'
  | 'customer_phone'
  | 'created_at'
> & {
  payment_method: string;
  payment_status: string;
  order_items: {
    variant_id: string | null;
    product_name: string;
    variant_label: string | null;
    quantity: number;
    unit_price: number;
    total_price: number;
    gst_rate?: number | null;
    hsn_code?: string | null;
    order_item_costs?: { cost_rupees: number } | null;
  }[];
};

const ORDER_COLUMNS =
  'id, order_number, status, fulfillment_type, subtotal, delivery_charge, handling_fee, ' +
  'tip_amount, discount_amount, coupon_code, total_amount, customer_name, customer_phone, ' +
  'created_at, payment_method, payment_status, ' +
  // Everything, so the page still loads before the GST columns are added.
  'order_items(*, order_item_costs(cost_rupees))';

function toItem(
  variantId: string | null,
  name: string,
  packSize: string,
  quantity: number,
  unitPrice: number,
  lineTotal: number
): TransactionItem {
  const productKey = variantId ?? `${name} ${packSize}`;
  return { productKey, name, packSize, quantity, unitPrice, lineTotal };
}

const BILL_PAYMENTS: Record<BillPayment, PaymentMethod> = {
  cash: 'Cash',
  upi: 'UPI / Online',
  credit: 'Pay Later',
};

function fromSale(sale: Sale): Transaction {
  const items = sale.items.map((item) => ({
    ...toItem(
      item.variant_id,
      item.name,
      item.label,
      item.quantity,
      item.price,
      saleItemTotal(item)
    ),
    gstRate: item.gst_rate,
    hsnCode: item.hsn_code,
    cost: item.cost,
  }));
  const roundOff = sale.round_off ?? 0;
  return {
    id: sale.id,
    reference: billNumber(sale),
    customerName: sale.customer_name ?? 'Walk-in customer',
    customerPhone: sale.customer_phone,
    channel: 'Shop bill',
    date: new Date(sale.created_at),
    paymentMethod: sale.payment_method ? BILL_PAYMENTS[sale.payment_method] : 'Shop bill',
    isPaid: true,
    credit: sale.credit_rupees ?? 0,
    status: 'Completed',
    stage: 'Sold in the shop',
    items,
    subtotal: round(sale.total_rupees - roundOff),
    // Already taken off the items.
    discount: 0,
    charges: roundOff === 0 ? [] : [{ label: 'Round off', amount: roundOff }],
    totalAmount: sale.total_rupees,
  };
}

/** What a refund has in common, whether it is of a bill or of an online order. */
function fromRefund(
  refund: Refund,
  customer: { customer_name?: string | null; customer_phone?: string | null },
  fallbackName: string,
  stage: string
): Transaction {
  const deliveryCharges = refund.charges_rupees ?? 0;
  return {
    id: refund.id,
    reference: refund.refund_number,
    customerName: customer.customer_name ?? fallbackName,
    customerPhone: customer.customer_phone ?? null,
    channel: 'Refund',
    date: new Date(refund.created_at),
    paymentMethod: BILL_PAYMENTS[refund.payment_method],
    isPaid: true,
    credit: refund.credit_rupees ?? 0,
    status: 'Completed',
    stage,
    items: refund.items.map((item) => ({
      ...toItem(item.variant_id, item.name, item.label, item.quantity, item.price, item.amount),
      gstRate: item.gst_rate,
      hsnCode: item.hsn_code,
      cost: item.cost,
      isLost: !refund.is_restocked,
    })),
    subtotal: round(refund.amount_rupees - refund.round_off - deliveryCharges),
    discount: 0,
    charges: [
      { label: 'Delivery and handling', amount: deliveryCharges },
      { label: 'Round off', amount: refund.round_off },
    ].filter(({ amount }) => amount !== 0),
    totalAmount: refund.amount_rupees,
  };
}

function orderStatus(status: OrderStatus): TransactionStatus {
  if (status === 'delivered') return 'Completed';
  return status === 'rejected' || status === 'cancelled' ? 'Cancelled' : 'Pending';
}

function fromOrder(order: OrderRow): Transaction {
  return {
    id: order.id,
    reference: order.order_number,
    customerName: order.customer_name ?? 'Customer',
    customerPhone: order.customer_phone,
    channel: order.fulfillment_type === 'pickup' ? 'Pickup' : 'Home delivery',
    date: new Date(order.created_at),
    paymentMethod: order.payment_method === 'cod' ? 'COD' : 'UPI / Online',
    isPaid: order.payment_status === 'paid',
    status: orderStatus(order.status),
    stage: ORDER_STATUS_LABELS[order.status],
    items: order.order_items.map((item) => ({
      ...toItem(
        item.variant_id,
        item.product_name,
        item.variant_label ?? '',
        item.quantity,
        item.unit_price,
        item.total_price
      ),
      gstRate: item.gst_rate,
      hsnCode: item.hsn_code,
      cost: item.order_item_costs?.cost_rupees,
    })),
    subtotal: order.subtotal,
    discount: order.discount_amount,
    charges: orderCharges(order),
    totalAmount: order.total_amount,
  };
}

/** Every shop bill, refund and online order the shop has had, newest first. */
export async function loadTransactions(businessId: string): Promise<Transaction[]> {
  const [sales, orders, orderRefunds] = await Promise.all([
    fetchAll<Sale>((from, to) =>
      supabase
        .from('sales')
        .select('*, refunds(*)')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, to)
    ),
    fetchAll<OrderRow>((from, to) =>
      supabase
        .from('orders')
        .select(ORDER_COLUMNS)
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, to)
    ),
    fetchAll<Refund & { order_id: string }>((from, to) =>
      supabase
        .from('refunds')
        .select('*')
        .eq('business_id', businessId)
        .not('order_id', 'is', null)
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, to)
    ),
  ]);
  const bills = sales.flatMap((sale) => [
    fromSale(sale),
    ...(sale.refunds ?? []).map((refund) =>
      fromRefund(refund, sale, 'Walk-in customer', `For bill ${billNumber(sale)}`)
    ),
  ]);
  const ordersById = new Map(orders.map((order) => [order.id, order]));
  const returned = orderRefunds.map((refund) => {
    const order = ordersById.get(refund.order_id);
    return fromRefund(
      refund,
      order ?? {},
      'Customer',
      `For order ${order?.order_number ?? ''}`.trim()
    );
  });
  return [...bills, ...orders.map(fromOrder), ...returned].sort(
    (a, b) => b.date.getTime() - a.date.getTime()
  );
}
