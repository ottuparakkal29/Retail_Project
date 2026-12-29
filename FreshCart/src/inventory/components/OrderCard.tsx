import React, { useEffect, useState } from 'react';
import { ArrowRight, Bike, Check, ChevronDown, MapPin, Phone } from 'lucide-react';

import { DeliveryPerson } from '@/lib/delivery';
import { bulkSaving, isOpenOrder, Order, orderCharges, OrderStatus, slotText } from '@/lib/orders';

import { formatRupees, formatTimestamp } from '../utils/format';
import { nextStep, orderHistory, orderSteps } from '../utils/orderSteps';
import { GstSummary } from './GstSummary';
import { OrderProgress } from './OrderProgress';
import { OrderBillButton } from './OrderReceipt';
import { ProductThumbnail } from './ProductThumbnail';

export interface OrderActions {
  /** Resolves to true when saved. */
  onSetStatus: (order: Order, status: OrderStatus, reason?: string) => Promise<boolean>;
  /** Sends it with this person, or with the shop itself for null. Resolves to true when saved. */
  onAssign: (order: Order, staffId: string | null) => Promise<boolean>;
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
  /** The shop's delivery people. */
  people: DeliveryPerson[];
}

/** How long the button rests after a step, so that a double click does not skip the next one. */
const REST_MS = 800;

const REJECT_REASONS = ['Item not available', 'Shop is closed', 'Too far to deliver'];

const INPUT =
  'rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15';
const GREEN_BUTTON =
  'inline-flex items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-700 disabled:opacity-60';
const PLAIN_BUTTON =
  'inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60';

export const OrderCard: React.FC<OrderCardProps> = ({
  order,
  stock,
  people,
  onAssign,
  onSetStatus,
  onConfirmDelivery,
}) => {
  const isOpen = isOpenOrder(order);
  const isPickup = order.fulfillment_type === 'pickup';
  const [showDetails, setShowDetails] = useState(isOpen);
  // The details are built when they are first opened.
  const [detailsBuilt, setDetailsBuilt] = useState(isOpen);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [form, setForm] = useState<'reject' | 'code' | 'assign' | null>(null);

  const steps = orderSteps(order);
  const current = steps.findIndex((step) => step.status === order.status);
  const next = nextStep(order);
  const needsCode = order.status === 'out_for_delivery' && !isPickup;
  const team = people.filter((person) => person.joined);
  // With nobody in the team the shop delivers by itself, so there is nothing to choose.
  const choosesPerson = next?.status === 'out_for_delivery' && team.length > 0;
  const opensForm = needsCode ? 'code' : choosesPerson ? 'assign' : null;
  const person = people.find(({ id }) => id === order.delivery_staff_id);
  const slot = slotText(order);
  const itemCount = order.order_items.length;

  const change = async (status: OrderStatus, reason?: string) => {
    setSaving(true);
    setJustSaved(await onSetStatus(order, status, reason));
    setSaving(false);
  };

  const assign = async (staffId: string | null) => {
    setSaving(true);
    const saved = await onAssign(order, staffId);
    if (saved) setForm(null);
    setJustSaved(saved);
    setSaving(false);
  };

  useEffect(() => {
    if (!justSaved) return;
    const timer = window.setTimeout(() => setJustSaved(false), REST_MS);
    return () => window.clearTimeout(timer);
  }, [justSaved]);

  const confirmCode = async (code: string) => {
    setSaving(true);
    const message = await onConfirmDelivery(order, code);
    setSaving(false);
    return message;
  };

  return (
    <article
      aria-label={`Order ${order.order_number}`}
      className="rounded-lg border border-slate-200 bg-white"
    >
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
            {current !== -1 && (
              <>
                {' · '}
                <span className="whitespace-nowrap">{`Stage ${current + 1} of ${steps.length}`}</span>
              </>
            )}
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
              onClick={() => setForm('reject')}
              className={`${PLAIN_BUTTON} grow whitespace-nowrap hover:border-red-300 hover:text-red-700 sm:grow-0`}
            >
              Reject
            </button>
          )}
          {next && (
            <button
              type="button"
              disabled={saving || justSaved}
              aria-expanded={opensForm ? form === opensForm : undefined}
              // A second click must not take the cursor out of the code box.
              onMouseDown={(e) => opensForm && form === opensForm && e.preventDefault()}
              onClick={() => (opensForm ? setForm(opensForm) : void change(next.status))}
              className={`${GREEN_BUTTON} grow whitespace-nowrap sm:grow-0`}
            >
              {saving ? 'Saving…' : justSaved ? 'Saved' : next.label}
              {justSaved ? <Check className="h-4 w-4" /> : <ArrowRight className="h-4 w-4" />}
            </button>
          )}
          <button
            type="button"
            aria-expanded={showDetails}
            onClick={() => {
              setDetailsBuilt(true);
              setShowDetails(!showDetails);
            }}
            className={`${PLAIN_BUTTON} grow whitespace-nowrap sm:grow-0`}
          >
            {showDetails ? 'Hide Details' : 'Show Details'}
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-300 motion-reduce:transition-none ${
                showDetails ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>
      </div>

      {order.status === 'out_for_delivery' && !isPickup && (team.length > 0 || person) && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-slate-200 px-4 py-3 text-sm text-slate-700 sm:px-5">
          <Bike className="h-4 w-4 text-emerald-600" />
          {person || order.delivery_staff_id ? (
            <span>
              <span className="font-semibold text-slate-900">
                {person?.name ?? 'Delivery person'}
              </span>
              {order.picked_up_at
                ? ` picked it up ${formatTimestamp(order.picked_up_at)}`
                : ' has not picked it up yet'}
            </span>
          ) : (
            <span>Your shop delivers it</span>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => setForm(form === 'assign' ? null : 'assign')}
            className="ml-auto font-medium text-emerald-700 hover:text-emerald-900"
          >
            {form === 'assign' ? 'Close' : 'Change person'}
          </button>
        </p>
      )}
      {form === 'assign' && (choosesPerson || order.status === 'out_for_delivery') && (
        <SlideOpen>
          <AssignForm
            team={team}
            current={
              order.status === 'out_for_delivery' ? (order.delivery_staff_id ?? null) : undefined
            }
            saving={saving}
            onAssign={(staffId) => void assign(staffId)}
          />
        </SlideOpen>
      )}
      {form === 'code' && needsCode && (
        <SlideOpen>
          <CodeForm saving={saving} onConfirm={confirmCode} onBack={() => setForm(null)} />
        </SlideOpen>
      )}
      {form === 'reject' && order.status === 'pending' && (
        <SlideOpen>
          <RejectForm
            listId={`reject-reasons-${order.id}`}
            saving={saving}
            onReject={(reason) => void change('rejected', reason)}
            onBack={() => setForm(null)}
          />
        </SlideOpen>
      )}

      {current === -1 ? (
        order.rejection_reason && (
          <p className="break-words border-t border-slate-200 px-4 py-4 text-sm text-red-700 sm:px-5">
            Reason: {order.rejection_reason}
          </p>
        )
      ) : (
        <OrderProgress order={order} steps={steps} current={current} noTimeText="Time not saved" />
      )}

      {/* The row grows from 0 to the height of its content, which makes it slide. */}
      <div
        inert={!showDetails}
        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${
          showDetails ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="min-h-0 overflow-hidden">
          {detailsBuilt && <Details order={order} stock={stock} />}
        </div>
      </div>
    </article>
  );
};

/** Who takes the order. One press sends it. */
export const AssignForm: React.FC<{
  title?: string;
  /** When the shop goes itself. */
  shopChoice?: { name: string; detail: string };
  team: DeliveryPerson[];
  /** Who has it now; undefined when it has not been sent yet. */
  current?: string | null;
  saving: boolean;
  onAssign: (staffId: string | null) => void;
}> = ({
  title = 'Who delivers it?',
  shopChoice = { name: 'My shop delivers it', detail: 'No live map for the customer' },
  team,
  current,
  saving,
  onAssign,
}) => {
  const choices = [
    ...team.map(({ id, name, open_orders, online }) => ({
      id: id as string | null,
      name,
      detail: !online
        ? 'Offline today'
        : open_orders
          ? `${open_orders} on the way now`
          : 'Free now',
      offline: !online,
    })),
    {
      id: null,
      ...shopChoice,
      offline: false,
    },
  ];
  return (
    <div
      role="group"
      aria-label={title.slice(0, -1)}
      className="border-t border-slate-200 bg-slate-50 px-4 py-4 sm:px-5"
    >
      <p className="text-sm font-medium text-slate-700">{title}</p>
      <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {choices.map(({ id, name, detail, offline }) => (
          <button
            key={id ?? 'shop'}
            type="button"
            disabled={saving || offline || id === current}
            onClick={() => onAssign(id)}
            className="rounded-md border border-slate-300 bg-white px-3.5 py-3 text-left transition-colors hover:border-emerald-600 hover:bg-emerald-50 disabled:opacity-60"
          >
            <span className="block break-words text-sm font-semibold text-slate-900">{name}</span>
            <span className="text-xs text-slate-600">{id === current ? 'Has it now' : detail}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

export const SlideOpen: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="grid grid-rows-[1fr] transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none starting:grid-rows-[0fr] starting:opacity-0">
    <div className="min-h-0 overflow-clip">{children}</div>
  </div>
);

const Details: React.FC<Pick<OrderCardProps, 'order' | 'stock'>> = ({ order, stock }) => {
  const isPickup = order.fulfillment_type === 'pickup';
  const wasReturned = order.status === 'rejected' || order.status === 'cancelled';
  // Items from before pack sizes did not change the stock.
  const changedStock = order.order_items.some((item) => item.variant_id);
  return (
    <div className="grid gap-x-8 gap-y-6 border-t border-slate-200 px-4 py-5 sm:px-5 lg:grid-cols-2">
      <section className="min-w-0">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">Order Items</h2>
          <OrderBillButton order={order} />
        </div>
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
                    {item.bulk_note && ` (${item.bulk_note})`}
                  </p>
                  {bulkSaving(item) > 0 && (
                    <p className="text-xs font-medium tabular-nums text-emerald-700">
                      Bulk price: {formatRupees(bulkSaving(item))} off
                    </p>
                  )}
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

export const CodeForm: React.FC<{
  label?: string;
  button?: string;
  help?: string;
  saving: boolean;
  /** Resolves to an error message, or null when saved. */
  onConfirm: (code: string) => Promise<string | null>;
  onBack: () => void;
}> = ({
  label = 'Customer’s 4-digit delivery code',
  button = 'Delivered, cash received',
  help = 'The customer sees the code in My Orders. Ask for it at the door.',
  saving,
  onConfirm,
  onBack,
}) => {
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
        {label}
        <span className="mt-1.5 flex flex-wrap gap-3">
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
            {saving ? 'Saving…' : button}
          </button>
          <button type="button" disabled={saving} onClick={onBack} className={PLAIN_BUTTON}>
            Go back
          </button>
        </span>
      </label>
      {problem && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {problem}
        </p>
      )}
      <p className="mt-2 text-[13px] text-slate-600">{help}</p>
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
