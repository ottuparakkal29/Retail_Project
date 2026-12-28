import React from 'react';
import { Bike, LocateFixed, Phone, Settings2 } from 'lucide-react';

import { DeliveryPerson, Place, progress, TeamOrder, toPlace } from '@/lib/delivery';

import { formatRupees } from '../../utils/format';
import { JoinCode } from './JoinCode';
import { count, GREEN, PLAIN } from './styles';

const AVATARS = [
  'bg-emerald-100 text-emerald-800',
  'bg-sky-100 text-sky-800',
  'bg-amber-100 text-amber-800',
  'bg-violet-100 text-violet-800',
];

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');

/** What the person chose on their own page comes first, also while they carry orders. */
function statusOf(person: DeliveryPerson, orders: TeamOrder[]) {
  if (!person.joined) return { text: 'Not joined yet', color: 'bg-slate-100 text-slate-600' };
  if (!person.online)
    return { text: 'Offline', color: 'bg-slate-200 text-slate-700', dot: 'bg-slate-500' };
  if (orders.some((order) => order.picked_up_at))
    return {
      text: 'On Delivery',
      color: 'bg-[#DCFCE7] text-[#166534]',
      dot: 'bg-[#16A34A] motion-safe:animate-pulse',
    };
  if (orders.length > 0) return { text: 'Pickup Ready', color: 'bg-amber-100 text-amber-800' };
  return { text: 'Available', color: 'bg-sky-100 text-sky-800' };
}

interface PersonCardProps {
  person: DeliveryPerson;
  /** Picks the colour. */
  index: number;
  /** What they have to deliver now, picked up first. */
  orders: TeamOrder[];
  shop: Place | null;
  trackedId?: string;
  onTrack: (orderId: string) => void;
  onManage: () => void;
}

export const PersonCard: React.FC<PersonCardProps> = ({
  person,
  index,
  orders,
  shop,
  trackedId,
  onTrack,
  onManage,
}) => {
  const status = statusOf(person, orders);
  const carried = orders.filter((order) => order.picked_up_at);
  const products = carried.reduce((sum, order) => sum + order.products, 0);
  const tracked = orders.some((order) => order.id === trackedId);
  // Undefined when they have nothing to deliver.
  const shown = orders.find((order) => order.id === trackedId) ?? orders.at(0);
  const home = shown ? toPlace(shown.lat, shown.lng) : null;
  const place = toPlace(person.lat, person.lng);
  // Without all three places there is no progress to show.
  const done = shop && home && place ? progress(shop, home, place) : null;
  const figures = [
    {
      label: 'Carrying',
      value: products,
      detail: count(carried.length, 'order'),
    },
    {
      label: 'Completed',
      value: person.done_today,
      detail: count(person.done_products, 'product'),
    },
    {
      label: 'Earned Today',
      value: formatRupees(person.earned_today),
      detail: 'Delivery + tip',
      color: 'text-[#15803D]',
    },
  ];

  return (
    <article
      aria-label={person.name}
      className={`flex h-full flex-col rounded-2xl border bg-white p-4 transition-[box-shadow,border-color] duration-300 sm:p-5 ${
        tracked ? 'border-[#16A34A] ring-1 ring-[#16A34A]' : 'border-slate-200 hover:shadow-md'
      }`}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full font-bold ${AVATARS[index % AVATARS.length]}`}
        >
          {initials(person.name)}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="break-words font-bold leading-snug text-slate-900">{person.name}</h3>
          <p className="font-mono text-xs text-slate-600">{person.phone}</p>
        </div>
        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors duration-300 ${status.color}`}
        >
          {status.dot && (
            <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${status.dot}`} />
          )}
          {status.text}
        </span>
      </div>
      <div className="mt-3 flex min-h-8 items-center gap-2 text-[13px] text-slate-600">
        <Bike className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1 break-words">
          {person.vehicle_type ?? 'No vehicle set'}
          {person.vehicle_number && (
            <span className="whitespace-nowrap font-mono text-xs"> · {person.vehicle_number}</span>
          )}
        </span>
        <button
          type="button"
          onClick={onManage}
          aria-label={`Manage ${person.name}`}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900"
        >
          <Settings2 className="h-3.5 w-3.5" />
          Manage
        </button>
      </div>

      <dl className="my-4 grid grid-cols-3 divide-x divide-slate-100 border-y border-slate-100 py-3 text-center">
        {figures.map(({ label, value, detail, color = 'text-slate-900' }) => (
          <div key={label} className="px-1">
            <dt className="text-[11px] text-slate-500">{label}</dt>
            <dd className={`text-lg font-bold tabular-nums ${color}`}>{value}</dd>
            <dd className="text-[11px] text-slate-500">{detail}</dd>
          </div>
        ))}
      </dl>

      <div className="mb-4 grow">
        {person.code ? (
          <JoinCode code={person.code} />
        ) : shown ? (
          <div
            className={`rounded-xl border p-3.5 text-[13px] ${
              shown.picked_up_at ? 'border-[#BBF7D0] bg-[#F0FDF4]' : 'border-slate-200 bg-slate-50'
            }`}
          >
            <p className="flex justify-between gap-2 font-semibold text-slate-900">
              <span className="min-w-0 break-words">
                <span className="font-mono">{shown.order_number}</span> ·{' '}
                {count(shown.products, 'product')}
              </span>
              {orders.length > 1 && (
                <span className="shrink-0 text-xs text-slate-600">+{orders.length - 1} more</span>
              )}
            </p>
            <p className="mt-0.5 truncate text-slate-600">
              {shown.picked_up_at ? 'To' : 'Waiting to pick up for'}{' '}
              {shown.customer_name ?? 'the customer'}
            </p>
            {!person.online && (
              <p className="mt-1 text-xs font-semibold text-slate-700">
                Offline: finishes this, gets no new orders.
              </p>
            )}
            {shown.picked_up_at && done !== null && (
              <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-[#BBF7D0]">
                <div
                  style={{ transform: `scaleX(${done})` }}
                  className="h-full origin-left rounded-full bg-[#16A34A] transition-transform duration-1000 ease-out motion-reduce:transition-none"
                />
              </div>
            )}
          </div>
        ) : (
          <p className="rounded-xl bg-slate-50 p-3.5 text-[13px] text-slate-600">
            {!person.online
              ? 'Offline today, so they get no new orders.'
              : person.joined
                ? 'Free for the next order.'
                : 'Make a new code under Manage.'}
          </p>
        )}
      </div>

      <div className="flex gap-2.5">
        <a href={`tel:${person.phone}`} aria-label={`Call ${person.name}`} className={PLAIN}>
          <Phone className="h-4 w-4 text-[#15803D]" />
          Call
        </a>
        <button
          type="button"
          disabled={!shown}
          aria-pressed={tracked}
          onClick={() => shown && onTrack(shown.id)}
          className={`min-w-0 grow ${GREEN} ${tracked ? '!bg-[#14532D]' : ''}`}
        >
          <LocateFixed className="h-4 w-4" />
          {tracked ? 'Tracking on Map' : shown ? 'Track on Map' : 'Nothing to track'}
        </button>
      </div>
    </article>
  );
};
