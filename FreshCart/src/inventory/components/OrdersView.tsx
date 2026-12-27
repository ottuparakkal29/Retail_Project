import React, { useState } from 'react';

import {
  formatOrderTime,
  isOpenOrder,
  Order,
  ORDER_STATUS_LABELS,
  orderCharges,
  OrderStatus,
  slotText,
} from '@/lib/orders';

import { formatRupees } from '../utils/format';
import { GstSummary } from './GstSummary';

interface OrdersViewProps {
  /** null until they have loaded. */
  orders: Order[] | null;
  /** Set when loading failed and there is nothing to show. */
  problem: string;
  /** Resolves to true when saved. */
  onSetStatus: (order: Order, status: OrderStatus, reason?: string) => Promise<boolean>;
  /** Finishes a home delivery. Resolves to an error message, or null when saved. */
  onConfirmDelivery: (order: Order, code: string) => Promise<string | null>;
}

type Filter = 'new' | 'active' | 'finished';

const FILTERS: { id: Filter; label: string; empty: string }[] = [
  { id: 'new', label: 'New', empty: 'No new orders. They appear here by themselves.' },
  { id: 'active', label: 'In progress', empty: 'No orders in progress.' },
  { id: 'finished', label: 'Finished', empty: 'No finished orders yet.' },
];

const REJECT_REASONS = ['Item not available', 'Shop is closed', 'Too far to deliver'];

function filterOf(order: Order): Filter {
  if (order.status === 'pending') return 'new';
  return isOpenOrder(order) ? 'active' : 'finished';
}

function nextStep(order: Order): { status: OrderStatus; label: string } | null {
  const isPickup = order.fulfillment_type === 'pickup';
  switch (order.status) {
    case 'pending':
      return { status: 'accepted', label: 'Accept order' };
    case 'accepted':
      return { status: 'preparing', label: 'Start preparing' };
    case 'preparing':
      return isPickup
        ? { status: 'ready_for_pickup', label: 'Ready for pickup' }
        : { status: 'out_for_delivery', label: 'Send for delivery' };
    case 'ready_for_pickup':
      return { status: 'delivered', label: 'Collected, cash received' };
    case 'out_for_delivery':
      return { status: 'delivered', label: 'Delivered, cash received' };
    default:
      return null;
  }
}

export const OrdersView: React.FC<OrdersViewProps> = ({
  orders,
  problem,
  onSetStatus,
  onConfirmDelivery,
}) => {
  const [filter, setFilter] = useState<Filter>('new');
  const shown = (orders ?? []).filter((order) => filterOf(order) === filter);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight text-slate-900">Orders</h1>

      <div
        role="group"
        aria-label="Show orders"
        className="flex w-fit max-w-full overflow-x-auto rounded-md border border-slate-300 bg-white"
      >
        {FILTERS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
            className={`whitespace-nowrap border-r border-slate-300 px-4 py-2 text-sm font-medium transition-colors last:border-r-0 ${
              filter === id ? 'bg-emerald-50 text-emerald-800' : 'text-slate-700 hover:bg-slate-50'
            }`}
          >
            {label}
            {id !== 'finished' && (
              <span className="ml-1.5 tabular-nums">
                ({(orders ?? []).filter((order) => filterOf(order) === id).length})
              </span>
            )}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p
          role="status"
          className="rounded-lg border border-slate-200 bg-white px-6 py-12 text-center text-sm text-slate-600"
        >
          {orders ? FILTERS.find((f) => f.id === filter)!.empty : problem || 'Loading orders…'}
        </p>
      ) : (
        <ul className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
          {shown.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              onSetStatus={onSetStatus}
              onConfirmDelivery={onConfirmDelivery}
            />
          ))}
        </ul>
      )}
    </div>
  );
};

const OrderCard: React.FC<
  { order: Order } & Pick<OrdersViewProps, 'onSetStatus' | 'onConfirmDelivery'>
> = ({ order, onSetStatus, onConfirmDelivery }) => {
  const [saving, setSaving] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [code, setCode] = useState('');
  const [codeProblem, setCodeProblem] = useState('');
  const needsCode = order.status === 'out_for_delivery' && order.fulfillment_type === 'delivery';
  const next = nextStep(order);

  const change = async (status: OrderStatus, why?: string) => {
    setSaving(true);
    await onSetStatus(order, status, why);
    setSaving(false);
  };

  const confirmCode = async () => {
    if (saving) return;
    if (code.length !== 4) return setCodeProblem('Enter the 4 digits.');
    setSaving(true);
    const message = await onConfirmDelivery(order, code);
    setSaving(false);
    setCodeProblem(message ?? '');
  };

  return (
    <li className="rounded-lg border border-slate-200 bg-white">
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div className="min-w-0">
          <p className="truncate text-base font-semibold text-slate-900">
            {order.customer_name ?? 'Customer'}
          </p>
          <p className="text-[13px] tabular-nums text-slate-600">
            {order.order_number} · {formatOrderTime(order.created_at)}
          </p>
        </div>
        <p className="shrink-0 text-right text-sm font-semibold text-slate-900">
          {ORDER_STATUS_LABELS[order.status]}
          <span className="block text-[13px] font-normal text-slate-600">
            {order.fulfillment_type === 'pickup' ? 'Collect from shop' : 'Home delivery'}
          </span>
        </p>
      </div>

      <div className="space-y-3 px-5 py-4 text-sm text-slate-700">
        {order.customer_phone && (
          <p>
            <a
              href={`tel:${order.customer_phone}`}
              className="font-medium tabular-nums text-emerald-700 hover:text-emerald-900"
            >
              {order.customer_phone}
            </a>
          </p>
        )}
        {order.delivery_address && (
          <p className="whitespace-pre-line break-words">{order.delivery_address}</p>
        )}
        {slotText(order) && <p className="font-medium text-slate-900">{slotText(order)}</p>}
        {order.customer_notes && (
          <p className="break-words rounded-md bg-amber-50 px-3 py-2 text-amber-900">
            Note: {order.customer_notes}
          </p>
        )}
        {order.rejection_reason && (
          <p className="break-words text-red-700">Reason: {order.rejection_reason}</p>
        )}

        <ul className="space-y-1.5 border-t border-slate-200 pt-3">
          {order.order_items.map((item) => (
            <li key={item.id} className="flex justify-between gap-3">
              <span>
                <span className="font-semibold text-slate-900">{item.quantity} ×</span>{' '}
                {item.product_name}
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
        <p className="flex justify-between border-t border-slate-200 pt-3 text-base font-bold text-slate-900">
          <span>{isOpenOrder(order) ? 'Cash to collect' : 'Total'}</span>
          <span className="tabular-nums">{formatRupees(order.total_amount)}</span>
        </p>
      </div>

      {needsCode ? (
        <form
          noValidate
          className="border-t border-slate-200 px-5 py-4"
          onSubmit={(e) => {
            e.preventDefault();
            void confirmCode();
          }}
        >
          <label className="block text-sm font-medium text-slate-700">
            Customer’s 4-digit delivery code
            <span className="mt-1.5 flex gap-3">
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={4}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.replace(/\D/g, ''));
                  setCodeProblem('');
                }}
                className="w-24 rounded-md border border-slate-300 px-3 py-2.5 text-center font-mono text-base tracking-widest focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
              />
              <button
                type="submit"
                disabled={saving}
                className="flex-1 rounded-md bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
              >
                {saving ? 'Saving…' : 'Delivered, cash received'}
              </button>
            </span>
          </label>
          {codeProblem && (
            <p role="alert" className="mt-2 text-sm text-red-700">
              {codeProblem}
            </p>
          )}
          <p className="mt-2 text-[13px] text-slate-600">
            The customer sees the code in My Orders. Ask for it at the door.
          </p>
        </form>
      ) : rejecting ? (
        <form
          className="space-y-3 border-t border-slate-200 px-5 py-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (reason.trim() && !saving) void change('rejected', reason.trim());
          }}
        >
          <label className="block text-sm font-medium text-slate-700">
            Why can’t you take this order? The customer will see this.
            <input
              type="text"
              autoFocus
              maxLength={300}
              list="reject-reasons"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2.5 text-sm focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
            />
          </label>
          <datalist id="reject-reasons">
            {REJECT_REASONS.map((text) => (
              <option key={text} value={text} />
            ))}
          </datalist>
          <div className="flex gap-3">
            <button
              type="submit"
              disabled={saving || !reason.trim()}
              className="rounded-md bg-red-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
            >
              Reject order
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => setRejecting(false)}
              className="rounded-md px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Go back
            </button>
          </div>
        </form>
      ) : (
        next && (
          <div className="flex gap-3 border-t border-slate-200 px-5 py-4">
            <button
              type="button"
              disabled={saving}
              onClick={() => void change(next.status)}
              className="flex-1 rounded-md bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
            >
              {saving ? 'Saving…' : next.label}
            </button>
            {order.status === 'pending' && (
              <button
                type="button"
                disabled={saving}
                onClick={() => setRejecting(true)}
                className="rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:border-red-300 hover:text-red-700 disabled:opacity-60"
              >
                Reject
              </button>
            )}
          </div>
        )
      )}
    </li>
  );
};
