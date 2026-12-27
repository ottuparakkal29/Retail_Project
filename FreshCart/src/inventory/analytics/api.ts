import { Order, ORDER_STATUS_LABELS, orderCharges, OrderStatus } from '@/lib/orders';
import { supabase } from '@/lib/supabase';

import { fetchAll } from '../api';
import type { Sale } from '../types/inventory';
import type { Transaction, TransactionItem, TransactionStatus } from './types';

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
  }[];
};

const ORDER_COLUMNS =
  'id, order_number, status, fulfillment_type, subtotal, delivery_charge, handling_fee, ' +
  'tip_amount, discount_amount, coupon_code, total_amount, customer_name, customer_phone, ' +
  'created_at, payment_method, payment_status, ' +
  // Everything, so the page still loads before the GST columns are added.
  'order_items(*)';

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

function fromSale(sale: Sale): Transaction {
  const items = sale.items.map((item) => ({
    ...toItem(
      item.variant_id,
      item.name,
      item.label,
      item.quantity,
      item.price,
      item.price * item.quantity
    ),
    gstRate: item.gst_rate,
    hsnCode: item.hsn_code,
  }));
  return {
    id: sale.id,
    reference: `BILL-${sale.id.slice(0, 8).toUpperCase()}`,
    customerName: sale.customer_name ?? 'Walk-in customer',
    customerPhone: sale.customer_phone,
    channel: 'Shop bill',
    date: new Date(sale.created_at),
    paymentMethod: 'Shop bill',
    isPaid: true,
    status: 'Completed',
    stage: 'Sold in the shop',
    items,
    subtotal: sale.total_rupees,
    discount: 0,
    charges: [],
    totalAmount: sale.total_rupees,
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
    })),
    subtotal: order.subtotal,
    discount: order.discount_amount,
    charges: orderCharges(order),
    totalAmount: order.total_amount,
  };
}

/** Every shop bill and online order the shop has had, newest first. */
export async function loadTransactions(businessId: string): Promise<Transaction[]> {
  const [sales, orders] = await Promise.all([
    fetchAll<Sale>((from, to) =>
      supabase
        .from('sales')
        .select('id, customer_name, customer_phone, items, total_rupees, created_at')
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
  ]);
  return [...sales.map(fromSale), ...orders.map(fromOrder)].sort(
    (a, b) => b.date.getTime() - a.date.getTime()
  );
}
