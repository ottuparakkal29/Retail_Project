import React, { useState } from 'react';
import {
  Banknote,
  ChevronDown,
  CircleCheck,
  MapPin,
  Navigation,
  Phone,
  ShieldCheck,
  Store,
} from 'lucide-react';

import { formatRupees, formatTimestamp } from '@/inventory/utils/format';
import { DeliveryOrder, DeliveryShop, distanceKm, formatDistance, toPlace } from '@/lib/delivery';

interface DeliveryCardProps {
  order: DeliveryOrder;
  shop: DeliveryShop;
  onMap: boolean;
  onShowMap: () => void;
  /** Each resolves to an error message, or null when saved. */
  onStart: () => Promise<string | null>;
  onFinish: (code: string) => Promise<string | null>;
}

const BUTTON =
  'inline-flex h-10 items-center justify-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition-colors';
const GREEN =
  'inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#15803D] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#166534] disabled:opacity-60';

export function DeliveryCard({
  order,
  shop,
  onMap,
  onShowMap,
  onStart,
  onFinish,
}: DeliveryCardProps) {
  const [showItems, setShowItems] = useState(false);
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const delivered = order.status === 'delivered';
  const cash = order.payment_method === 'cod';
  const home = toPlace(order.lat, order.lng);
  const from = toPlace(shop.shop_lat, shop.shop_lng);
  const units = order.items.reduce((sum, item) => sum + item.quantity, 0);

  const save = async (work: () => Promise<string | null>) => {
    if (saving) return;
    setSaving(true);
    setProblem((await work()) ?? '');
    setSaving(false);
  };

  const handleFinish = (event: React.FormEvent) => {
    event.preventDefault();
    if (code.length !== 4) return setProblem('Enter the 4 digits.');
    void save(() => onFinish(code));
  };

  return (
    <article
      aria-label={`Order ${order.order_number}`}
      className={`rounded-2xl border bg-white transition-colors duration-300 ${
        onMap ? 'border-[#16A34A] ring-1 ring-[#16A34A]' : 'border-stone-200'
      }`}
    >
      <header className="flex flex-wrap items-center gap-2.5 border-b border-stone-100 px-4 py-3.5 sm:px-5">
        <h3 className="font-mono text-base font-semibold text-stone-900">{order.order_number}</h3>
        <span className="rounded-md bg-[#DCFCE7] px-2.5 py-1 text-xs font-semibold text-[#14532D]">
          {delivered ? 'Delivered' : order.picked_up_at ? 'On the way' : 'Ready to pick up'}
        </span>
        <span
          className={`ml-auto inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold ${
            cash ? 'bg-amber-100 text-amber-800' : 'bg-[#F0FDF4] text-[#15803D]'
          }`}
        >
          {cash ? <Banknote className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
          {cash
            ? `${delivered ? 'Cash collected' : 'Collect'} ${formatRupees(order.total)}`
            : 'Already paid'}
        </span>
      </header>

      <div className="space-y-4 px-4 py-4 sm:px-5">
        <div className="flex gap-3">
          <Store className="mt-0.5 h-5 w-5 shrink-0 text-[#15803D]" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-xs text-stone-500">Pickup</p>
            <p className="font-semibold text-stone-900">{shop.shop_name}</p>
            {shop.shop_address && (
              <p className="break-words text-[13px] text-stone-600">{shop.shop_address}</p>
            )}
          </div>
        </div>
        <div className="flex gap-3">
          <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="flex justify-between gap-3 text-xs text-stone-500">
              <span>
                Drop-off
                {from && home && ` · ${formatDistance(distanceKm(from, home))} straight line`}
              </span>
              <span className="shrink-0 font-mono font-semibold text-[#15803D]">
                Payout {formatRupees(order.payout)}
              </span>
            </p>
            <p className="font-semibold text-stone-900">{order.customer_name ?? 'Customer'}</p>
            <p className="whitespace-pre-line break-words text-[13px] text-stone-700">
              {order.address ?? 'No address given'}
            </p>
            {order.notes && (
              <p className="mt-1 break-words text-[13px] italic text-stone-600">
                Note: {order.notes}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {order.customer_phone && (
            <a
              href={`tel:${order.customer_phone}`}
              className={`${BUTTON} border-stone-300 text-stone-800 hover:bg-stone-50`}
            >
              <Phone className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
              Call
            </a>
          )}
          <button
            type="button"
            aria-pressed={onMap}
            onClick={onShowMap}
            className={`${BUTTON} ${
              onMap
                ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#14532D]'
                : 'border-stone-300 text-stone-800 hover:bg-stone-50'
            }`}
          >
            <Navigation className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
            {onMap ? 'On the map' : 'Show on map'}
          </button>
          <button
            type="button"
            aria-expanded={showItems}
            onClick={() => setShowItems(!showItems)}
            className="ml-auto inline-flex h-10 items-center gap-1.5 text-sm font-medium text-stone-700"
          >
            {units} {units === 1 ? 'item' : 'items'}
            <ChevronDown
              aria-hidden="true"
              className={`h-4 w-4 transition-transform duration-300 motion-reduce:transition-none ${
                showItems ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>

        <div
          inert={!showItems}
          className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${
            showItems ? 'grid-rows-[1fr] opacity-100' : '!mt-0 grid-rows-[0fr] opacity-0'
          }`}
        >
          <ul className="min-h-0 divide-y divide-stone-100 overflow-hidden text-[13px]">
            {order.items.map((item) => (
              <li key={item.id} className="flex justify-between gap-3 py-2">
                <span className="min-w-0 break-words text-stone-900">
                  {item.name}{' '}
                  <span className="text-stone-500">
                    {item.label} × {item.quantity}
                  </span>
                </span>
                <span className="font-mono tabular-nums">{formatRupees(item.total)}</span>
              </li>
            ))}
          </ul>
        </div>

        {delivered ? (
          <div className="flex items-center gap-3 rounded-xl bg-stone-50 px-4 py-3.5">
            <CircleCheck className="h-5 w-5 shrink-0 text-[#15803D]" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-[#14532D]">Order Delivered Successfully</p>
              {order.delivered_at && (
                <p className="text-[13px] text-stone-600">
                  Handed over {formatTimestamp(order.delivered_at)}
                </p>
              )}
            </div>
            <span className="font-mono text-sm font-semibold text-[#15803D]">
              +{formatRupees(order.payout)}
            </span>
          </div>
        ) : order.picked_up_at ? (
          <form
            noValidate
            onSubmit={handleFinish}
            className="space-y-2.5 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] p-4"
          >
            <label className="block text-sm font-medium text-[#14532D]">
              Customer’s 4-digit code
              <span className="mt-1.5 flex flex-wrap gap-2.5">
                <input
                  id={`code-${order.id}`}
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={4}
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value.replace(/\D/g, ''));
                    setProblem('');
                  }}
                  className="h-12 w-32 rounded-xl border border-[#86EFAC] bg-white text-center font-mono text-xl font-semibold tracking-[0.3em] focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
                />
                <button type="submit" disabled={saving} className={`${GREEN} grow`}>
                  {saving ? 'Checking…' : cash ? 'Cash received, delivered' : 'Delivered'}
                </button>
              </span>
            </label>
            <p className="text-xs text-stone-600">Ask for the code at the door.</p>
          </form>
        ) : (
          <button
            type="button"
            disabled={saving}
            onClick={() => void save(onStart)}
            className={`${GREEN} w-full`}
          >
            {saving ? 'Saving…' : 'I have picked it up'}
          </button>
        )}
        {problem && (
          <p role="alert" className="text-sm text-red-700">
            {problem}
          </p>
        )}
      </div>
    </article>
  );
}
