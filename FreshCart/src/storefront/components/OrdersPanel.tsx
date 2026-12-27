import { useState } from 'react';

import { errorMessage } from '@/inventory/api';
import { GstSummary } from '@/inventory/components/GstSummary';
import {
  customerStatus,
  formatOrderTime,
  isOpenOrder,
  Order,
  orderCharges,
  setOrderStatus,
  slotText,
} from '@/lib/orders';

import { formatRupees } from '../data/mockStoreData';

interface OrdersPanelProps {
  /** null until they have loaded. */
  orders: Order[] | null;
  onChanged: () => Promise<void>;
}

// The signed-in customer's orders. They update by themselves while the page is open.
export function OrdersPanel({ orders, onChanged }: OrdersPanelProps) {
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleCancel(orderId: string) {
    setSaving(true);
    setProblem('');
    try {
      await setOrderStatus(orderId, 'cancelled');
    } catch (error) {
      setProblem(errorMessage(error));
    }
    setConfirmingId(null);
    await onChanged();
    setSaving(false);
  }

  if (!orders?.length) {
    return (
      <p role="status" className="py-8 text-center text-sm text-[#4B5563]">
        {orders ? 'You have not ordered anything yet.' : 'Loading your orders…'}
      </p>
    );
  }

  return (
    <div>
      {problem && (
        <p role="alert" className="mb-3 text-sm font-medium text-[#B91C1C]">
          {problem}
        </p>
      )}
      <ul className="space-y-3">
        {orders.map((order) => {
          const status = customerStatus(order);
          const failed = order.status === 'rejected' || order.status === 'cancelled';
          return (
            <li key={order.id} className="rounded-xl border border-[#E5E7EB] p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#111827]">
                    {order.business_profiles?.business_name ?? 'Shop'}
                  </p>
                  <p className="text-xs tabular-nums text-[#4B5563]">
                    {order.order_number} · {formatOrderTime(order.created_at)}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                    failed
                      ? 'bg-[#FEF2F2] text-[#B91C1C]'
                      : isOpenOrder(order)
                        ? 'bg-[#FEF3C7] text-[#92400E]'
                        : 'bg-[#ECFDF5] text-[#15803D]'
                  }`}
                >
                  {status.label}
                </span>
              </div>
              <p className="mt-2 text-sm text-[#4B5563]">{status.detail}</p>
              {isOpenOrder(order) && slotText(order) && (
                <p className="mt-1 text-sm text-[#4B5563]">{slotText(order)}</p>
              )}
              {isOpenOrder(order) &&
                order.fulfillment_type === 'delivery' &&
                order.delivery_otp && (
                  <p className="mt-2 rounded-lg bg-[#F0FDF4] px-3 py-2 text-sm text-[#14532D]">
                    Delivery code{' '}
                    <span className="font-bold tracking-widest tabular-nums">
                      {order.delivery_otp}
                    </span>
                    . Tell it to the rider when your order arrives.
                  </p>
                )}

              <ul className="mt-3 space-y-1 border-t border-[#E5E7EB] pt-3 text-sm text-[#4B5563]">
                {order.order_items.map((item) => (
                  <li key={item.id} className="flex justify-between gap-3">
                    <span>
                      {item.quantity} × {item.product_name}
                      {item.variant_label && ` (${item.variant_label})`}
                    </span>
                    <span className="tabular-nums">{formatRupees(item.total_price)}</span>
                  </li>
                ))}
                {orderCharges(order).map((charge) => (
                  <li key={charge.label} className="flex justify-between gap-3">
                    <span>{charge.label}</span>
                    <span className="tabular-nums">{formatRupees(charge.amount)}</span>
                  </li>
                ))}
                <GstSummary
                  items={order.order_items.map((item) => ({
                    amount: item.total_price,
                    rate: item.gst_rate,
                  }))}
                  discount={order.discount_amount}
                />
              </ul>
              <p className="mt-2 flex justify-between text-sm font-bold text-[#111827]">
                <span>Total</span>
                <span className="tabular-nums">{formatRupees(order.total_amount)}</span>
              </p>

              {(order.status === 'pending' ||
                (isOpenOrder(order) && order.business_profiles?.contact_phone)) && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {order.business_profiles?.contact_phone && (
                    <a
                      href={`tel:${order.business_profiles.contact_phone}`}
                      className="rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-sm font-semibold text-[#111827] hover:bg-[#F0FDF4]"
                    >
                      Call shop
                    </a>
                  )}
                  {order.status === 'pending' && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        confirmingId === order.id
                          ? void handleCancel(order.id)
                          : setConfirmingId(order.id)
                      }
                      className="rounded-lg border border-[#FECACA] px-3.5 py-2 text-sm font-semibold text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-60"
                    >
                      {confirmingId === order.id ? 'Yes, cancel this order' : 'Cancel order'}
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
