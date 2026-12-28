import React, { lazy, Suspense } from 'react';
import { Navigation, Phone } from 'lucide-react';

import { ProgressBar } from '@/delivery/components/ProgressBar';
import { formatMinutes } from '@/delivery/route';
import { usePlace } from '@/delivery/usePlace';
import { useRoute } from '@/delivery/useRoute';
import { DeliveryTeam, distanceKm, formatDistance, progress, TeamOrder } from '@/lib/delivery';

import { CARD, count, PLAIN } from './styles';

const LiveMap = lazy(() => import('@/delivery/components/LiveMap'));

/** Older than this, a place is not called live. */
const STALE_MS = 60000;

interface LiveTrackingProps {
  team: DeliveryTeam;
  shopName: string;
  /** The orders that are out with someone. */
  orders: TeamOrder[];
  order?: TeamOrder;
  onSelect: (orderId: string) => void;
}

export const LiveTracking: React.FC<LiveTrackingProps> = ({
  team,
  shopName,
  orders,
  order,
  onSelect,
}) => {
  const nameOf = (staffId: string | null) =>
    team.people.find((person) => person.id === staffId)?.name ?? 'Delivery person';
  const person = team.people.find(({ id }) => id === order?.staff_id);
  const carries = !!order?.picked_up_at;

  const shopPlace = usePlace(team.shop_lat, team.shop_lng);
  const homePlace = usePlace(order?.lat, order?.lng);
  const lastPlace = usePlace(person?.lat, person?.lng);
  const personPlace = carries ? lastPlace : null;
  const customer = order?.customer_name ?? 'the customer';
  const { position } = useRoute(personPlace ?? shopPlace, homePlace, customer);

  const age = person?.seen_at ? Date.parse(team.now) - Date.parse(person.seen_at) : 0;
  const stale = age > STALE_MS;
  const km = position
    ? position.metresLeft / 1000
    : homePlace && (personPlace ?? shopPlace)
      ? distanceKm((personPlace ?? shopPlace)!, homePlace)
      : null;
  const left =
    km === null
      ? null
      : `${formatDistance(km)}${position && !stale ? ` · about ${formatMinutes(position.secondsLeft)}` : ''}`;

  let state = 'Nobody is on the road';
  if (order && !homePlace) state = 'No pin from the customer';
  else if (order && !carries) state = left ? `Not picked up · ${left}` : 'Not picked up yet';
  else if (order && !personPlace) state = 'Waiting for GPS';
  else if (order && stale) state = `Last seen ${Math.round(age / 60000)} min ago`;
  else if (left) state = `${left} left`;

  return (
    <section aria-label="Live tracking" className={`p-4 sm:p-5 ${CARD}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-[#15803D]">
            <Navigation className="h-3.5 w-3.5" />
            Live Deliveryman Tracking
            {order && <span className="font-mono"> · {order.order_number}</span>}
          </p>
          <h2 className="mt-0.5 break-words text-lg font-bold text-slate-900">
            {order
              ? `${nameOf(order.staff_id)} ${carries ? 'is carrying' : 'will pick up'} ${count(order.products, 'product')} ${carries ? 'to' : 'for'} ${customer}`
              : 'Nobody is on the road right now'}
          </h2>
          <p className="break-words text-[13px] text-slate-600">
            {order?.address ?? 'Send an order with a delivery person to follow it here.'}
          </p>
        </div>
        <div className="flex max-w-full flex-wrap gap-2.5">
          {orders.length > 1 && (
            <div
              role="group"
              aria-label="Order on the map"
              className="no-scrollbar flex max-w-full overflow-x-auto rounded-xl bg-slate-100 p-1 sm:flex-wrap"
            >
              {orders.map((each) => (
                <button
                  key={each.id}
                  type="button"
                  title={each.order_number}
                  aria-pressed={each === order}
                  onClick={() => onSelect(each.id)}
                  className={`shrink-0 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                    each === order ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {nameOf(each.staff_id).split(' ')[0]} · {each.order_number.split('-').pop()}
                </button>
              ))}
            </div>
          )}
          {person && (
            <a href={`tel:${person.phone}`} className={PLAIN}>
              <Phone className="h-4 w-4 text-[#15803D]" />
              Call
            </a>
          )}
        </div>
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200">
        <Suspense fallback={<div className="h-[360px] bg-slate-100 sm:h-[400px]" />}>
          <LiveMap
            shop={shopPlace}
            home={homePlace}
            person={personPlace}
            homeLabel="Customer"
            line={position?.line}
          >
            <span className="ml-auto pr-1 text-right text-xs font-semibold text-slate-700">
              {state}
            </span>
          </LiveMap>
        </Suspense>
        {order && (
          <ProgressBar
            done={progress(shopPlace, homePlace, personPlace)}
            from={shopName}
            to={customer}
          />
        )}
      </div>
    </section>
  );
};
