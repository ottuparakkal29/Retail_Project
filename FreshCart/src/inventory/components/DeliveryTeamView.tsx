import React, { useCallback, useRef, useState } from 'react';
import {
  CircleCheck,
  MapPin,
  Package,
  Plus,
  Search,
  ShoppingBag,
  Store,
  Truck,
} from 'lucide-react';

import { DeliveryPerson, DeliveryTeam, toPlace } from '@/lib/delivery';

import { Assignments } from './team/Assignments';
import { LiveTracking } from './team/LiveTracking';
import { PersonCard } from './team/PersonCard';
import { PersonDialog } from './team/PersonDialog';
import { ShopPinDialog } from './team/ShopPinDialog';
import { CARD, count, GREEN, PLAIN } from './team/styles';

interface DeliveryTeamViewProps {
  /** null until it has loaded. */
  team: DeliveryTeam | null;
  problem: string;
  shopName: string;
  onChanged: () => Promise<void>;
  /** Resolves to true when saved. */
  onAssign: (orderId: string, staffId: string | null) => Promise<boolean>;
}

type Filter = 'all' | 'carrying' | 'available' | 'offline';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'carrying', label: 'Carrying' },
  { id: 'available', label: 'Available' },
  { id: 'offline', label: 'Offline' },
];

/** Someone who has not joined yet cannot take orders, so they count as offline. */
const isOnline = (person: DeliveryPerson) => person.joined && person.online;
/** Someone who went offline with orders to finish is in two of the lists. */
const belongsTo = (person: DeliveryPerson, filter: Filter): boolean =>
  filter === 'all' ||
  (filter === 'carrying' && person.open_orders > 0) ||
  (filter === 'available' && isOnline(person) && person.open_orders === 0) ||
  (filter === 'offline' && !isOnline(person));

const total = (orders: { products: number }[]) =>
  orders.reduce((sum, order) => sum + order.products, 0);

/** The shop's delivery people, where they are, and who brings which order. */
export const DeliveryTeamView: React.FC<DeliveryTeamViewProps> = ({
  team,
  problem,
  shopName,
  onChanged,
  onAssign,
}) => {
  const [dialog, setDialog] = useState<'add' | 'pin' | { personId: string } | null>(null);
  const [trackedId, setTrackedId] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const closeDialog = useCallback(() => setDialog(null), []);
  const [searchText, setSearchText] = useState('');
  const mapRef = useRef<HTMLDivElement>(null);

  if (!team) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Delivery Team</h1>
        <p role={problem ? 'alert' : 'status'} className={`p-5 text-sm text-slate-600 ${CARD}`}>
          {problem || 'Loading your team…'}
        </p>
      </div>
    );
  }

  const { people, today } = team;
  // The ones on the road first, so that the map starts with something moving.
  const out = team.orders
    .filter((order) => order.status === 'out_for_delivery' && order.staff_id)
    .sort((a, b) => Number(!a.picked_up_at) - Number(!b.picked_up_at));
  const tracked = out.find((order) => order.id === trackedId) ?? out.at(0);
  const onTheRoad = team.orders.filter(
    (order) => order.status === 'out_for_delivery' && (order.picked_up_at || !order.staff_id)
  );
  const waiting = team.orders.filter(
    (order) =>
      order.status === 'preparing' ||
      (order.status === 'out_for_delivery' && order.staff_id && !order.picked_up_at)
  );
  const shopPlace = toPlace(team.shop_lat, team.shop_lng);
  const managed =
    typeof dialog === 'object' ? people.find(({ id }) => id === dialog?.personId) : undefined;

  const search = searchText.trim().toLowerCase();
  const shown = people.filter(
    (person) =>
      belongsTo(person, filter) &&
      [person.name, person.phone, person.vehicle_number].some((text) =>
        text?.toLowerCase().includes(search)
      )
  );

  const track = (orderId: string) => {
    setTrackedId(orderId);
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    mapRef.current?.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
  };

  const kpis = [
    {
      label: 'Total Orders Today',
      value: today.orders,
      detail: `${count(today.products, 'product')}, home delivery`,
      Icon: ShoppingBag,
    },
    {
      label: 'Total Delivered',
      value: today.delivered,
      extra: today.orders ? `(${Math.round((today.delivered / today.orders) * 100)}%)` : '',
      detail: `${count(today.delivered_products, 'product')} delivered`,
      Icon: CircleCheck,
    },
    {
      label: 'Carrying Right Now',
      value: onTheRoad.length,
      detail: `${count(total(onTheRoad), 'product')} on the road`,
      Icon: Truck,
    },
    {
      label: 'Pending Pickup',
      value: waiting.length,
      detail: `${count(total(waiting), 'product')} waiting at shop`,
      Icon: Package,
    },
  ];

  return (
    <div className="space-y-5">
      <header
        className={`animate-rise-in flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5 ${CARD}`}
      >
        <div className="flex min-w-0 items-center gap-4">
          <span className="hidden h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#14532D] text-white sm:flex">
            <Store className="h-7 w-7" />
          </span>
          <div className="min-w-0">
            <p className="break-words text-[13px] text-slate-600">
              <span className="font-semibold text-[#15803D]">{shopName}</span> ·{' '}
              {people.filter(isOnline).length} / {people.length} online
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Delivery Team &amp; Shop Overview
            </h1>
            <p className="text-[13px] text-slate-600">
              Follow today’s orders, what each deliveryman carries, and where they are.
            </p>
          </div>
        </div>
        <div className="flex w-full flex-wrap gap-2.5 sm:w-auto">
          <button type="button" onClick={() => setDialog('pin')} className={`grow ${PLAIN}`}>
            <MapPin className="h-4 w-4 text-[#15803D]" />
            Shop location
          </button>
          <button type="button" onClick={() => setDialog('add')} className={`grow ${GREEN}`}>
            <Plus className="h-4 w-4" />
            Add Deliveryman
          </button>
        </div>
      </header>

      {problem && (
        <p role="alert" className="text-sm text-red-700">
          Not up to date: {problem}
        </p>
      )}
      {!shopPlace && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Your shop is not on the map yet. Directions and live tracking need it.
          <button
            type="button"
            onClick={() => setDialog('pin')}
            className="font-semibold underline underline-offset-2"
          >
            Set it now
          </button>
        </div>
      )}

      <div
        role="group"
        aria-label="Today"
        className="animate-rise-in grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4"
      >
        {kpis.map(({ label, value, extra, detail, Icon }) => (
          <div key={label} className={`p-4 ${CARD}`}>
            <div className="flex items-start justify-between gap-2 text-[13px] text-slate-600">
              {label}
              <Icon className="h-4 w-4 shrink-0 text-[#15803D]" />
            </div>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900">
              {value} {extra && <span className="text-sm text-[#15803D]">{extra}</span>}
            </p>
            <p className="mt-0.5 text-xs text-slate-600">{detail}</p>
          </div>
        ))}
      </div>

      <div ref={mapRef} className="animate-rise-in scroll-mt-20">
        <LiveTracking
          team={team}
          shopName={shopName}
          orders={out}
          order={tracked}
          onSelect={setTrackedId}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="relative w-full sm:w-72">
          <span className="sr-only">Search your team</span>
          <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search name, phone, vehicle…"
            className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3 text-sm focus:border-[#15803D] focus:outline-none focus:ring-4 focus:ring-[#16A34A]/15"
          />
        </label>
        <div
          role="group"
          aria-label="Show people"
          className="no-scrollbar flex max-w-full overflow-x-auto rounded-xl bg-slate-100 p-1"
        >
          {FILTERS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
              className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-medium transition-colors sm:px-3.5 ${
                filter === id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {label} ({people.filter((person) => belongsTo(person, id)).length})
            </button>
          ))}
        </div>
      </div>

      {shown.length > 0 ? (
        <ul aria-label="Delivery people" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((person) => (
            <li key={person.id} className="min-w-0">
              <PersonCard
                person={person}
                index={people.indexOf(person)}
                orders={out.filter((order) => order.staff_id === person.id)}
                shop={shopPlace}
                trackedId={tracked?.id}
                onTrack={track}
                onManage={() => setDialog({ personId: person.id })}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className={`px-5 py-10 text-center text-sm text-slate-600 ${CARD}`}>
          {people.length === 0
            ? 'Nobody yet. Until you add someone, your shop delivers its own orders.'
            : 'Nobody matches.'}
        </p>
      )}

      <Assignments
        orders={team.orders}
        people={people}
        trackedId={tracked?.id}
        onTrack={track}
        onAssign={onAssign}
      />

      {dialog === 'add' && (
        <PersonDialog shopName={shopName} onChanged={onChanged} onClose={closeDialog} />
      )}
      {managed && (
        <PersonDialog
          key={managed.id}
          person={managed}
          shopName={shopName}
          onChanged={onChanged}
          onClose={closeDialog}
        />
      )}
      {dialog === 'pin' && (
        <ShopPinDialog saved={shopPlace} onChanged={onChanged} onClose={closeDialog} />
      )}
    </div>
  );
};
