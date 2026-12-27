import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  House,
  MapPin,
  Package,
  Phone,
  ShoppingBag,
  Store,
  Truck,
} from 'lucide-react';

import { isOpenOrder, Order, orderCharges, OrderStatus, slotText } from '@/lib/orders';

import { formatRupees, formatTimestamp } from '../utils/format';
import { nextStep, orderHistory, OrderStep, orderSteps, stepTime } from '../utils/orderSteps';
import { GstSummary } from './GstSummary';
import { ProductThumbnail } from './ProductThumbnail';

export interface OrderActions {
  /** Resolves to true when saved. */
  onSetStatus: (order: Order, status: OrderStatus, reason?: string) => Promise<boolean>;
  /** Finishes a home delivery. Resolves to an error message, or null when saved. */
  onConfirmDelivery: (order: Order, code: string) => Promise<string | null>;
}

export interface StockInfo {
  sku: string;
  image?: string;
}

interface OrderCardProps extends OrderActions {
  order: Order;
  /** By pack size id. Packs that were deleted are missing. */
  stock: Map<string, StockInfo>;
}

const REJECT_REASONS = ['Item not available', 'Shop is closed', 'Too far to deliver'];

const STEP_ICONS: Partial<Record<OrderStatus, typeof Check>> = {
  pending: ClipboardList,
  accepted: Store,
  preparing: Package,
  ready_for_pickup: ShoppingBag,
  out_for_delivery: Truck,
  delivered: House,
};

const INPUT =
  'rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15';
const GREEN_BUTTON =
  'inline-flex items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-700 disabled:opacity-60';
const PLAIN_BUTTON =
  'inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60';

export const OrderCard: React.FC<OrderCardProps> = ({
  order,
  stock,
  onSetStatus,
  onConfirmDelivery,
}) => {
  const isOpen = isOpenOrder(order);
  const isPickup = order.fulfillment_type === 'pickup';
  const [showDetails, setShowDetails] = useState(isOpen);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<'reject' | 'code' | null>(null);

  const steps = orderSteps(order);
  const current = steps.findIndex((step) => step.status === order.status);
  const next = nextStep(order);
  const needsCode = order.status === 'out_for_delivery' && !isPickup;
  const slot = slotText(order);
  const itemCount = order.order_items.length;

  const change = async (status: OrderStatus, reason?: string) => {
    setSaving(true);
    await onSetStatus(order, status, reason);
    setSaving(false);
  };

  const confirmCode = async (code: string) => {
    setSaving(true);
    const message = await onConfirmDelivery(order, code);
    setSaving(false);
    return message;
  };

  return (
    <li className="rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4 sm:px-5">
        <div className="min-w-0">
          <p className="break-words text-sm text-slate-600">
            <span className="font-mono font-semibold text-slate-900">{order.order_number}</span>
            {' · '}
            <span className="font-semibold text-slate-900">
              {order.customer_name ?? 'Customer'}
            </span>
            {` · ${isPickup ? 'Cash at shop' : 'COD'} · ${itemCount} ${itemCount === 1 ? 'item' : 'items'}`}
          </p>
          <p className="mt-1 text-[13px] text-slate-600">
            <span
              className={`font-semibold ${current === -1 ? 'text-red-700' : 'text-emerald-700'}`}
            >
              {current === -1
                ? order.status === 'rejected'
                  ? 'Rejected'
                  : 'Cancelled by customer'
                : steps[current].label}
            </span>
            {` · ${isPickup ? 'Customer collects from shop' : (slot ?? 'Home delivery')}`}
            {current !== -1 && ` · Stage ${current + 1} of ${steps.length}`}
          </p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
          <p className="flex w-full items-center justify-between sm:mr-2 sm:block sm:w-auto sm:text-right">
            <span className="block text-xs text-slate-500">Total</span>
            <span className="font-mono text-base font-semibold tabular-nums text-slate-900">
              {formatRupees(order.total_amount)}
            </span>
          </p>
          {order.status === 'pending' && (
            <button
              type="button"
              disabled={saving}
              aria-expanded={form === 'reject'}
              onClick={() => setForm(form === 'reject' ? null : 'reject')}
              className={`${PLAIN_BUTTON} grow whitespace-nowrap hover:border-red-300 hover:text-red-700 sm:grow-0`}
            >
              Reject
            </button>
          )}
          {next && (
            <button
              type="button"
              disabled={saving}
              aria-expanded={needsCode ? form === 'code' : undefined}
              onClick={() =>
                needsCode ? setForm(form === 'code' ? null : 'code') : void change(next.status)
              }
              className={`${GREEN_BUTTON} grow whitespace-nowrap sm:grow-0`}
            >
              {saving ? 'Saving…' : next.label}
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            aria-expanded={showDetails}
            onClick={() => setShowDetails(!showDetails)}
            className={`${PLAIN_BUTTON} grow whitespace-nowrap sm:grow-0`}
          >
            {showDetails ? 'Hide Details' : 'Show Details'}
            {showDetails ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {form === 'code' && needsCode && <CodeForm saving={saving} onConfirm={confirmCode} />}
      {form === 'reject' && order.status === 'pending' && (
        <RejectForm
          listId={`reject-reasons-${order.id}`}
          saving={saving}
          onReject={(reason) => void change('rejected', reason)}
          onBack={() => setForm(null)}
        />
      )}

      {current === -1 ? (
        order.rejection_reason && (
          <p className="break-words border-t border-slate-200 px-4 py-4 text-sm text-red-700 sm:px-5">
            Reason: {order.rejection_reason}
          </p>
        )
      ) : (
        <Progress order={order} steps={steps} current={current} />
      )}

      {showDetails && <Details order={order} stock={stock} />}
    </li>
  );
};

const Progress: React.FC<{
  order: Order;
  steps: OrderStep[];
  current: number;
}> = ({ order, steps, current }) => (
  <ol
    aria-label="Order progress"
    className="grid grid-cols-5 border-t border-slate-200 px-1 py-5 sm:px-5"
  >
    {steps.map((step, index) => {
      // The last step has nothing after it, so reaching it finishes it.
      const done = index < current || current === steps.length - 1;
      const reached = index <= current;
      const Icon = done ? Check : STEP_ICONS[step.status]!;
      const time = stepTime(order, step.status);
      return (
        <li
          key={step.status}
          aria-current={index === current ? 'step' : undefined}
          className="relative flex flex-col items-center px-0.5 text-center"
        >
          {index > 0 && (
            <span
              aria-hidden
              className={`absolute right-1/2 top-4 h-0.5 w-full -translate-y-1/2 ${
                reached ? 'bg-emerald-600' : 'bg-slate-200'
              }`}
            />
          )}
          <span
            className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full ${
              reached
                ? 'bg-emerald-600 text-white'
                : 'border border-slate-300 bg-white text-slate-400'
            } ${reached && !done ? 'ring-4 ring-emerald-100' : ''}`}
          >
            <Icon className="h-4 w-4" />
          </span>
          <span
            className={`mt-2.5 text-xs font-semibold ${reached ? 'text-slate-900' : 'text-slate-500'}`}
          >
            {step.label}
          </span>
          {reached && (
            <span className="mt-0.5 font-mono text-[11px] text-slate-600">
              {time ? formatTimestamp(time) : 'Time not saved'}
            </span>
          )}
          <span className="mt-0.5 hidden text-[11px] text-slate-500 sm:block">{step.place}</span>
        </li>
      );
    })}
  </ol>
);

const Details: React.FC<Pick<OrderCardProps, 'order' | 'stock'>> = ({ order, stock }) => {
  const isPickup = order.fulfillment_type === 'pickup';
  const wasReturned = order.status === 'rejected' || order.status === 'cancelled';
  // Items from before pack sizes did not change the stock.
  const changedStock = order.order_items.some((item) => item.variant_id);
  return (
    <div className="grid gap-x-8 gap-y-6 border-t border-slate-200 px-4 py-5 sm:px-5 lg:grid-cols-2">
      <section className="min-w-0">
        <h2 className="text-sm font-semibold text-slate-900">Order Items</h2>
        <ul
          aria-label="Order items"
          className="mt-3 divide-y divide-slate-200 rounded-md border border-slate-200"
        >
          {order.order_items.map((item) => {
            const info = item.variant_id ? stock.get(item.variant_id) : undefined;
            return (
              <li key={item.id} className="flex items-center gap-3 px-3 py-2.5">
                <ProductThumbnail src={info?.image} alt={item.product_name} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-medium text-slate-900">
                    {item.product_name}
                  </p>
                  <p className="break-words text-xs text-slate-600">
                    {[item.variant_label, info?.sku].filter(Boolean).map((text) => `${text} · `)}
                    <span className="font-semibold text-slate-900">Qty {item.quantity}</span>
                  </p>
                </div>
                <span className="shrink-0 font-mono text-sm tabular-nums text-slate-900">
                  {formatRupees(item.total_price)}
                </span>
              </li>
            );
          })}
        </ul>
        {changedStock && (
          <p className="mt-2 text-xs text-slate-500">
            {wasReturned
              ? 'Items were put back in stock and recorded in Audit Log.'
              : 'Inventory automatically deducted and recorded in Audit Log.'}
          </p>
        )}

        <ul aria-label="Order total" className="mt-4 space-y-1.5 text-sm text-slate-700">
          {orderCharges(order).map((charge) => (
            <li key={charge.label} className="flex justify-between gap-3">
              <span>{charge.label}</span>
              <span className="font-mono tabular-nums">{formatRupees(charge.amount)}</span>
            </li>
          ))}
          <GstSummary
            items={order.order_items.map((item) => ({
              amount: item.total_price,
              rate: item.gst_rate,
            }))}
            discount={order.discount_amount}
          />
          <li className="flex justify-between gap-3 border-t border-slate-200 pt-2 font-semibold text-slate-900">
            <span>{isOpenOrder(order) ? 'Cash to collect' : 'Total'}</span>
            <span className="font-mono tabular-nums">{formatRupees(order.total_amount)}</span>
          </li>
        </ul>
      </section>

      <div className="min-w-0 space-y-6">
        <section>
          <h2 className="text-sm font-semibold text-slate-900">
            {isPickup ? 'Pickup Details' : 'Delivery Details'}
          </h2>
          <div className="mt-3 space-y-2.5 text-sm text-slate-700">
            <p className="flex gap-2.5">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <span className="min-w-0 whitespace-pre-line break-words">
                {isPickup
                  ? 'The customer collects it from your shop.'
                  : (order.delivery_address ?? 'No address given')}
              </span>
            </p>
            {order.customer_phone && (
              <p className="flex gap-2.5">
                <Phone className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <a
                  href={`tel:${order.customer_phone}`}
                  className="font-mono tabular-nums text-emerald-700 hover:text-emerald-900"
                >
                  {order.customer_phone}
                </a>
              </p>
            )}
            {order.customer_notes && (
              <p className="break-words rounded-md bg-amber-50 px-3 py-2 text-amber-900">
                Note: {order.customer_notes}
              </p>
            )}
          </div>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-slate-900">
            {isPickup ? 'Order History' : 'Shipment History'}
          </h2>
          <ol aria-label="History" className="mt-3 space-y-3">
            {orderHistory(order).map((event, index) => (
              <li key={event.label} className="flex gap-3">
                <span
                  aria-hidden
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                    index > 0 ? 'bg-slate-300' : wasReturned ? 'bg-red-600' : 'bg-emerald-600'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap justify-between gap-x-3 text-sm font-medium text-slate-900">
                    {event.label}
                    <span className="font-mono text-xs font-normal text-slate-600">
                      {event.time ? formatTimestamp(event.time) : 'Time not saved'}
                    </span>
                  </p>
                  <p className="break-words text-[13px] text-slate-600">{event.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
};

const CodeForm: React.FC<{
  saving: boolean;
  /** Resolves to an error message, or null when saved. */
  onConfirm: (code: string) => Promise<string | null>;
}> = ({ saving, onConfirm }) => {
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState('');
  return (
    <form
      noValidate
      className="border-t border-slate-200 bg-slate-50 px-4 py-4 sm:px-5"
      onSubmit={async (e) => {
        e.preventDefault();
        if (saving) return;
        if (code.length !== 4) return setProblem('Enter the 4 digits.');
        setProblem((await onConfirm(code)) ?? '');
      }}
    >
      <label className="block w-fit text-sm font-medium text-slate-700">
        Customer’s 4-digit delivery code
        <span className="mt-1.5 flex gap-3">
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            maxLength={4}
            value={code}
            onChange={(e) => {
              setCode(e.target.value.replace(/\D/g, ''));
              setProblem('');
            }}
            className={`${INPUT} w-24 text-center font-mono tracking-widest`}
          />
          <button type="submit" disabled={saving} className={GREEN_BUTTON}>
            {saving ? 'Saving…' : 'Delivered, cash received'}
          </button>
        </span>
      </label>
      {problem && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {problem}
        </p>
      )}
      <p className="mt-2 text-[13px] text-slate-600">
        The customer sees the code in My Orders. Ask for it at the door.
      </p>
    </form>
  );
};

const RejectForm: React.FC<{
  listId: string;
  saving: boolean;
  onReject: (reason: string) => void;
  onBack: () => void;
}> = ({ listId, saving, onReject, onBack }) => {
  const [reason, setReason] = useState('');
  return (
    <form
      className="space-y-3 border-t border-slate-200 bg-slate-50 px-4 py-4 sm:px-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (reason.trim() && !saving) onReject(reason.trim());
      }}
    >
      <label className="block max-w-xl text-sm font-medium text-slate-700">
        Why can’t you take this order? The customer will see this.
        <input
          type="text"
          autoFocus
          maxLength={300}
          list={listId}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className={`${INPUT} mt-1.5 w-full`}
        />
      </label>
      <datalist id={listId}>
        {REJECT_REASONS.map((text) => (
          <option key={text} value={text} />
        ))}
      </datalist>
      <div className="flex gap-3">
        <button
          type="submit"
          disabled={saving || !reason.trim()}
          className="rounded-md bg-red-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50"
        >
          Reject order
        </button>
        <button type="button" disabled={saving} onClick={onBack} className={PLAIN_BUTTON}>
          Go back
        </button>
      </div>
    </form>
  );
};
