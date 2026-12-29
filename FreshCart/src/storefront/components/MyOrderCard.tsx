import { useState } from 'react';
import { ChevronDown, KeyRound, MapPin, Navigation, Phone, RotateCcw, Store } from 'lucide-react';

import { errorMessage } from '@/inventory/api';
import { GstSummary } from '@/inventory/components/GstSummary';
import { OrderProgress } from '@/inventory/components/OrderProgress';
import { OrderBillButton } from '@/inventory/components/OrderReceipt';
import { ProductThumbnail } from '@/inventory/components/ProductThumbnail';
import { formatTimestamp } from '@/inventory/utils/format';
import { orderHistory, orderSteps } from '@/inventory/utils/orderSteps';
import {
  bulkSaving,
  customerStatus,
  isOpenOrder,
  Order,
  orderCharges,
  setOrderStatus,
  slotText,
} from '@/lib/orders';
import { MyReturns, unitsLeft } from '@/lib/returns';

import { formatRupees } from '../data/mockStoreData';
import { ReturnDialog } from './returns/ReturnDialog';
import { ReturnPanel } from './returns/ReturnPanel';

interface MyOrderCardProps {
  order: Order;
  returns: MyReturns;
  /** By pack size id. */
  photos: Map<string, string | undefined>;
  onChanged: () => Promise<void>;
  /** Opens the live map. */
  onTrack: () => void;
}

const PLAIN_BUTTON =
  'inline-flex grow items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 sm:grow-0';

export function MyOrderCard({ order, returns, photos, onChanged, onTrack }: MyOrderCardProps) {
  const isOpen = isOpenOrder(order);
  const isPickup = order.fulfillment_type === 'pickup';
  const [showDetails, setShowDetails] = useState(isOpen);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');

  const steps = orderSteps(order, 'customer');
  const current = steps.findIndex((step) => step.status === order.status);
  const status = customerStatus(order);
  const slot = slotText(order);
  const shop = order.business_profiles;
  const itemCount = order.order_items.length;
  const orderReturns = returns.returns.filter((item) => item.order_id === order.id);
  const until = returns.until[order.id];
  const canReturn =
    !!until && [...unitsLeft(order, returns.returns).values()].some((units) => units > 0);
  const [returning, setReturning] = useState(false);
  const closeReturn = () => setReturning(false);

  async function handleCancel() {
    setSaving(true);
    setProblem('');
    try {
      await setOrderStatus(order.id, 'cancelled');
    } catch (error) {
      setProblem(errorMessage(error));
    }
    await onChanged();
    setConfirming(false);
    setSaving(false);
  }

  return (
    <article
      aria-label={`Order ${order.order_number}`}
      className="rounded-xl border border-slate-200 bg-white transition-shadow duration-300 hover:shadow-[0_12px_32px_-20px_rgba(20,83,45,0.45)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4 sm:px-5">
        <div className="min-w-0">
          <p className="break-words text-sm text-slate-600">
            <span className="font-semibold tabular-nums text-slate-900">{order.order_number}</span>
            {' · '}
            <span className="font-semibold text-slate-900">{shop?.business_name ?? 'Shop'}</span>
            {` · ${isPickup ? 'Cash at shop' : 'COD'} · ${itemCount} ${itemCount === 1 ? 'item' : 'items'}`}
          </p>
          <p className="mt-1 text-[13px] text-slate-600">
            <span
              className={`font-semibold ${current === -1 ? 'text-red-700' : 'text-emerald-700'}`}
            >
              {current === -1 ? status.label : steps[current].label}
            </span>
            {` · ${isPickup ? 'Collect from shop' : (slot ?? 'Home delivery')}`}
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
            <span className="text-base font-semibold tabular-nums text-slate-900">
              {formatRupees(order.total_amount)}
            </span>
          </p>
          {order.status === 'out_for_delivery' && order.delivery_staff_id && (
            <button
              type="button"
              onClick={onTrack}
              className="inline-flex grow items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-700 px-3.5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 sm:grow-0"
            >
              <Navigation className="h-4 w-4" aria-hidden="true" />
              Track live
            </button>
          )}
          {isOpen && shop?.contact_phone && (
            <a href={`tel:${shop.contact_phone}`} className={PLAIN_BUTTON}>
              <Phone className="h-4 w-4" aria-hidden="true" />
              Call shop
            </a>
          )}
          <button
            type="button"
            aria-expanded={showDetails}
            onClick={() => setShowDetails(!showDetails)}
            className={PLAIN_BUTTON}
          >
            {showDetails ? 'Hide Details' : 'Show Details'}
            <ChevronDown
              aria-hidden="true"
              className={`h-4 w-4 transition-transform duration-300 motion-reduce:transition-none ${
                showDetails ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>
      </div>

      {current === -1 ? (
        <p className="break-words border-t border-slate-200 px-4 py-4 text-sm text-red-700 sm:px-5">
          {status.detail}
        </p>
      ) : (
        <OrderProgress order={order} steps={steps} current={current} />
      )}

      {isOpen && !isPickup && order.delivery_otp && (
        <div className="mx-4 mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 sm:mx-5">
          <p className="flex min-w-0 items-center gap-2.5 text-sm text-emerald-900">
            <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <span className="block font-semibold">Delivery code</span>
              Tell it to the rider only when your order arrives.
            </span>
          </p>
          <p
            aria-label={`Delivery code ${order.delivery_otp}`}
            className="flex gap-1.5 text-lg font-bold tabular-nums text-emerald-900"
          >
            {[...order.delivery_otp].map((digit, index) => (
              <span
                key={index}
                aria-hidden="true"
                className="flex h-9 w-8 items-center justify-center rounded-md border border-emerald-200 bg-white"
              >
                {digit}
              </span>
            ))}
          </p>
        </div>
      )}

      {orderReturns.map((item) => (
        <ReturnPanel key={item.id} item={item} onChanged={onChanged} />
      ))}
      {canReturn && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-t border-slate-200 px-4 py-3.5 sm:px-5">
          <button
            type="button"
            onClick={() => setReturning(true)}
            className="inline-flex grow items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-emerald-600 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-700 transition-colors hover:bg-emerald-50 sm:grow-0"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Return or replace
          </button>
          <span className="text-[13px] text-slate-600">
            Something wrong? You can ask until {formatTimestamp(until)}.
          </span>
        </div>
      )}
      {returning && (
        <ReturnDialog
          order={order}
          returns={returns.returns}
          photos={photos}
          onClose={closeReturn}
          onSent={() => void onChanged()}
        />
      )}

      {/* The row grows from 0 to the height of its content, which makes it slide. */}
      <div
        inert={!showDetails}
        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${
          showDetails ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="min-h-0 overflow-hidden">
          <Details order={order} photos={photos} />
        </div>
      </div>

      {(order.status === 'pending' || problem) && (
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 px-4 py-3.5 sm:px-5">
          {order.status === 'pending' && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => (confirming ? void handleCancel() : setConfirming(true))}
                className="rounded-lg border border-red-200 px-3.5 py-2 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:opacity-60"
              >
                {saving ? 'Cancelling…' : confirming ? 'Yes, cancel this order' : 'Cancel order'}
              </button>
              {confirming && !saving && (
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  Keep it
                </button>
              )}
              {!confirming && (
                <span className="text-xs text-slate-500">
                  You can cancel until the shop accepts it.
                </span>
              )}
            </>
          )}
          {problem && (
            <p role="alert" className="text-sm font-medium text-red-700">
              {problem}
            </p>
          )}
        </div>
      )}
    </article>
  );
}

function Details({ order, photos }: Pick<MyOrderCardProps, 'order' | 'photos'>) {
  const isPickup = order.fulfillment_type === 'pickup';
  const isOpen = isOpenOrder(order);
  const failed = order.status === 'rejected' || order.status === 'cancelled';
  return (
    <div className="grid gap-x-8 gap-y-6 border-t border-slate-200 px-4 py-5 sm:px-5 lg:grid-cols-2">
      <section className="min-w-0">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">Order Items</h2>
          <OrderBillButton order={order} />
        </div>
        <ul
          aria-label="Order items"
          className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200"
        >
          {order.order_items.map((item) => (
            <li key={item.id} className="flex items-center gap-3 px-3 py-2.5">
              <ProductThumbnail
                src={item.variant_id ? photos.get(item.variant_id) : undefined}
                alt={item.product_name}
                size="md"
              />
              <div className="min-w-0 flex-1">
                <p className="break-words text-sm font-medium text-slate-900">
                  {item.product_name}
                </p>
                <p className="break-words text-xs text-slate-600">
                  {item.variant_label && `${item.variant_label} · `}
                  <span className="font-semibold text-slate-900">Qty {item.quantity}</span>
                  {item.bulk_note && ` (${item.bulk_note})`}
                </p>
                {bulkSaving(item) > 0 && (
                  <p className="text-xs font-medium tabular-nums text-emerald-700">
                    Bulk price: you saved {formatRupees(bulkSaving(item))}
                  </p>
                )}
              </div>
              <span className="shrink-0 text-sm font-medium tabular-nums text-slate-900">
                {formatRupees(item.total_price)}
              </span>
            </li>
          ))}
        </ul>
        <ul aria-label="Order total" className="mt-4 space-y-1.5 text-sm text-slate-700">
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
          <li className="flex justify-between gap-3 border-t border-slate-200 pt-2 font-semibold text-slate-900">
            <span>{isOpen ? 'Cash to pay' : 'Total'}</span>
            <span className="tabular-nums">{formatRupees(order.total_amount)}</span>
          </li>
        </ul>
      </section>

      <div className="min-w-0 space-y-6">
        <section>
          <h2 className="text-sm font-semibold text-slate-900">
            {isPickup ? 'Pickup Details' : 'Delivery Details'}
          </h2>
          <div className="mt-3 space-y-2.5 text-sm text-slate-700">
            {isPickup ? (
              <p className="flex gap-2.5">
                <Store className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                Collect it from {order.business_profiles?.business_name ?? 'the shop'}.
              </p>
            ) : (
              <p className="flex gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span className="min-w-0 whitespace-pre-line break-words">
                  {order.delivery_address ?? 'No address given'}
                </span>
              </p>
            )}
            {order.customer_phone && (
              <p className="flex gap-2.5 tabular-nums">
                <Phone className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                {order.customer_phone}
              </p>
            )}
            {order.customer_notes && (
              <p className="break-words rounded-md bg-amber-50 px-3 py-2 text-amber-900">
                Your note: {order.customer_notes}
              </p>
            )}
          </div>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-slate-900">Order History</h2>
          <ol aria-label="History" className="mt-3 space-y-3">
            {orderHistory(order, 'customer').map((event, index) => (
              <li key={event.label} className="flex gap-3">
                <span
                  aria-hidden="true"
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                    index > 0 ? 'bg-slate-300' : failed ? 'bg-red-600' : 'bg-emerald-600'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap justify-between gap-x-3 text-sm font-medium text-slate-900">
                    {event.label}
                    {event.time && (
                      <span className="text-xs font-normal tabular-nums text-slate-600">
                        {formatTimestamp(event.time)}
                      </span>
                    )}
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
}
