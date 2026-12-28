import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Copy, KeyRound, MapPin, Phone } from 'lucide-react';

import { ProgressBar } from '@/delivery/components/ProgressBar';
import { formatMinutes } from '@/delivery/route';
import { usePlace } from '@/delivery/usePlace';
import { useRoute } from '@/delivery/useRoute';
import { formatTimestamp } from '@/inventory/utils/format';
import { orderSteps, stepTime } from '@/inventory/utils/orderSteps';
import {
  distanceKm,
  formatDistance,
  loadOrderTracking,
  OrderTracking,
  progress,
} from '@/lib/delivery';
import { Order } from '@/lib/orders';

import { formatRupees } from '../data/mockStoreData';

const LiveMap = lazy(() => import('@/delivery/components/LiveMap'));

const POLL_MS = 5000;
/** Older than this, the place is shown as not live. */
const STALE_MS = 60000;
const CARD = 'rounded-2xl border p-4 sm:p-5';

interface TrackingPageProps {
  order: Order;
  leaving: boolean;
  onBack: () => void;
}

/** One order on a live map, over My Orders. */
export function TrackingPage({ order, leaving, onBack }: TrackingPageProps) {
  const [tracking, setTracking] = useState<OrderTracking | null>(null);
  const [offline, setOffline] = useState(false);
  const [copied, setCopied] = useState(false);
  const backRef = useRef<HTMLButtonElement>(null);
  const delivered = order.status === 'delivered';

  const loads = useRef({ started: 0, shown: 0 });
  const refresh = useCallback(async () => {
    const id = ++loads.current.started;
    try {
      const next = await loadOrderTracking(order.id);
      if (id < loads.current.shown) return;
      loads.current.shown = id;
      setTracking(next);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, [order.id]);

  // Also loads once more when the order's step changes.
  useEffect(() => {
    const sync = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const first = window.setTimeout(sync, 0);
    const timer = order.status === 'out_for_delivery' ? window.setInterval(sync, POLL_MS) : 0;
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [refresh, order.status]);

  useEffect(() => backRef.current?.focus({ preventScroll: true }), []);

  const shopPlace = usePlace(tracking?.shop_lat, tracking?.shop_lng);
  const homePlace = usePlace(tracking?.home_lat, tracking?.home_lng);
  const lastPlace = usePlace(tracking?.lat, tracking?.lng);
  const personPlace = delivered ? null : lastPlace;
  const shopName = order.business_profiles?.business_name ?? 'The shop';
  const person = tracking?.person_name ?? 'Your delivery partner';
  const age = tracking?.seen_at ? Date.parse(tracking.now) - Date.parse(tracking.seen_at) : 0;
  const stale = age > STALE_MS;
  const { position } = useRoute(
    tracking ? (personPlace ?? shopPlace) : null,
    delivered ? null : homePlace,
    'your home'
  );
  const away =
    personPlace && position
      ? formatDistance(position.metresLeft / 1000)
      : personPlace && homePlace
        ? formatDistance(distanceKm(personPlace, homePlace))
        : null;

  let title = 'Getting ready to leave';
  let detail = `${person} is about to pick up your order from ${shopName}.`;
  if (delivered) {
    const time = stepTime(order, 'delivered');
    title = time ? `Delivered ${formatTimestamp(time)}` : 'Delivered';
    detail = 'Handed over with your 4-digit code.';
  } else if (tracking?.picked_up_at) {
    const minutes = position && personPlace && !stale ? formatMinutes(position.secondsLeft) : null;
    title = away ? (minutes ? `About ${minutes} away` : `${away} away`) : 'On the way to you';
    detail = stale
      ? `Last seen ${Math.round(age / 60000)} min ago. The map continues when ${person} has signal.`
      : personPlace
        ? position
          ? `${person} is ${away} from you by road. Traffic can make it longer.`
          : `${person} is on the way. Distance is in a straight line.`
        : `${person} has your order. The place on the map appears when their GPS is on.`;
  }

  const steps = orderSteps(order, 'customer');
  const current = steps.findIndex((step) => step.status === order.status);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(order.delivery_otp ?? '');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // The code is on screen to read.
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tracking-title"
      className={`fixed inset-0 z-[60] overflow-y-auto overflow-x-hidden overscroll-contain bg-[#FAFAF9] ${
        leaving ? 'animate-page-leave pointer-events-none' : 'animate-page-enter'
      }`}
    >
      <header className="sticky top-0 z-[600] border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center px-4 py-3">
          <button
            ref={backRef}
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-semibold text-stone-700 hover:bg-emerald-50 hover:text-emerald-800"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to My Orders
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-16 pt-6">
        <h1 id="tracking-title" className="text-2xl font-bold tracking-tight text-stone-900">
          Live Order Tracking
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          {order.order_number} · {shopName} · {formatRupees(order.total_amount)} cash
        </p>

        <div className="mt-5 grid items-start gap-5 lg:grid-cols-[3fr_2fr]">
          <div className="min-w-0 space-y-4">
            <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
              <Suspense fallback={<div className="h-[360px] bg-stone-100 sm:h-[400px]" />}>
                <LiveMap
                  shop={shopPlace}
                  home={homePlace}
                  person={personPlace}
                  homeLabel="Your Home"
                  line={position?.line}
                >
                  <span className="ml-auto pr-1 text-xs font-medium text-stone-700">
                    {offline
                      ? 'No internet. Trying again…'
                      : delivered
                        ? 'Delivered'
                        : personPlace
                          ? stale
                            ? 'Not live right now'
                            : `Live${away ? ` · ${away}` : ''}`
                          : 'Waiting for GPS'}
                  </span>
                </LiveMap>
              </Suspense>
              <ProgressBar
                done={delivered ? 1 : progress(shopPlace, homePlace, personPlace)}
                from={shopName}
                to="Your Home"
              />
            </div>
            <div className={`flex gap-3 border-stone-200 bg-white ${CARD}`}>
              <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-[#15803D]" aria-hidden="true" />
              <div className="min-w-0 text-sm">
                <h2 className="font-semibold text-stone-900">Delivery Address</h2>
                <p className="whitespace-pre-line break-words text-stone-600">
                  {order.delivery_address}
                </p>
                {tracking && !homePlace && (
                  <p className="mt-1 text-[13px] text-stone-500">
                    This order has no pin, so your home is not on the map.
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="min-w-0 space-y-4">
            <section
              aria-label="Delivery status"
              className={`border-[#86EFAC] bg-[#F0FDF4] ${CARD}`}
            >
              <p className="text-xs font-semibold text-[#15803D]">
                {delivered ? 'Order Delivered' : 'Out for Delivery'}
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-stone-900">{title}</h2>
              <p className="mt-1 text-[13px] text-stone-600">{detail}</p>
              {tracking?.person_name && (
                <div className="mt-5 flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#15803D] font-bold text-white"
                  >
                    {tracking.person_name.charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-stone-900">
                      {tracking.person_name}
                    </p>
                    <p className="text-xs text-stone-600">Delivery partner of {shopName}</p>
                  </div>
                  {tracking.person_phone && (
                    <a
                      href={`tel:${tracking.person_phone}`}
                      className="inline-flex h-10 items-center gap-2 rounded-lg border border-stone-200 bg-white px-3.5 text-sm font-semibold text-stone-900 hover:bg-stone-50"
                    >
                      <Phone className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
                      Call
                    </a>
                  )}
                </div>
              )}
            </section>

            {order.delivery_otp && !delivered && (
              <section aria-label="Your code" className={`border-[#86EFAC] bg-[#F0FDF4] ${CARD}`}>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="flex items-center gap-2 text-sm font-bold text-[#14532D]">
                    <KeyRound className="h-4 w-4" aria-hidden="true" />
                    Your 4-Digit Handover Code
                  </h2>
                  <button
                    type="button"
                    onClick={() => void copyCode()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#BBF7D0] bg-white px-3 text-xs font-semibold text-stone-900"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p
                  aria-label={`Delivery code ${order.delivery_otp}`}
                  className="mt-4 grid grid-cols-4 gap-2.5 text-center text-2xl font-bold tabular-nums text-[#14532D]"
                >
                  {[...order.delivery_otp].map((digit, index) => (
                    <span
                      key={index}
                      aria-hidden="true"
                      className="rounded-xl border border-[#BBF7D0] bg-white py-3"
                    >
                      {digit}
                    </span>
                  ))}
                </p>
                <p className="mt-3 text-xs text-stone-600">
                  Tell it to the rider only when your order arrives.
                </p>
              </section>
            )}

            <section className={`border-stone-200 bg-white ${CARD}`}>
              <h2 className="text-sm font-bold text-stone-900">Delivery Progress</h2>
              <ol className="mt-4">
                {steps.map((step, index) => {
                  const reached = index <= current;
                  const time = reached ? stepTime(order, step.status) : null;
                  return (
                    <li key={step.status} className="relative flex gap-3 pb-5 last:pb-0">
                      {index < steps.length - 1 && (
                        <span
                          aria-hidden="true"
                          className={`absolute left-[9px] top-5 h-full w-0.5 ${
                            index < current ? 'bg-[#16A34A]' : 'bg-stone-200'
                          }`}
                        />
                      )}
                      <span
                        aria-hidden="true"
                        className={`relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                          reached ? 'bg-[#15803D] text-white' : 'border-2 border-stone-300 bg-white'
                        } ${index === current && !delivered ? 'animate-heartbeat' : ''}`}
                      >
                        {reached && <Check className="h-3 w-3" strokeWidth={3} />}
                      </span>
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-semibold ${reached ? 'text-stone-900' : 'text-stone-500'}`}
                        >
                          {step.label}
                        </p>
                        {time && <p className="text-xs text-stone-600">{formatTimestamp(time)}</p>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
