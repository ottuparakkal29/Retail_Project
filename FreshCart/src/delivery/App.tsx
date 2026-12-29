import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { LogOut, Navigation, Phone, Power, Radio, Store } from 'lucide-react';

import { errorMessage } from '@/inventory/api';
import { SignInView } from '@/inventory/components/SignInView';
import { formatRupees } from '@/inventory/utils/format';
import {
  DeliveryDashboard,
  DeliveryOrder,
  distanceKm,
  finishDelivery,
  formatDistance,
  leaveDeliveryTeam,
  loadDeliveryDashboard,
  progress,
  setDeliveryOnline,
  startDelivery,
  toPlace,
} from '@/lib/delivery';
import { collectReturn } from '@/lib/returns';
import { supabase } from '@/lib/supabase';

import { DeliveryCard } from './components/DeliveryCard';
import { DirectionsPage } from './components/DirectionsPage';
import { JoinForm } from './components/JoinForm';
import { JoinPage } from './components/JoinPage';
import { ProgressBar } from './components/ProgressBar';
import { ReturnJobCard } from './components/ReturnJobCard';
import { formatMinutes } from './route';
import { usePlace } from './usePlace';
import { useRoute } from './useRoute';
import { useShareLocation } from './useShareLocation';

const LiveMap = lazy(() => import('./components/LiveMap'));

const POLL_MS = 8000;
const CARD = 'rounded-2xl border border-stone-200 bg-white p-4 sm:p-5';
const PLAIN =
  'inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-stone-300 bg-white px-3.5 text-sm font-medium text-stone-800 transition-colors hover:bg-stone-50';

type Tab = 'all' | 'active' | 'completed';
const TABS: { id: Tab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'completed', label: 'Completed' },
];

const signOut = () => void supabase.auth.signOut({ scope: 'local' });
const firstName = (order: DeliveryOrder) => order.customer_name?.split(' ')[0] || 'Customer';

export function App() {
  // undefined while the saved session is being read.
  const [userId, setUserId] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) =>
      setUserId(session?.user.id ?? null)
    );
    return () => data.subscription.unsubscribe();
  }, []);

  return (
    <div className="inventory-app min-h-screen bg-[#FAFAF9] text-stone-900">
      {userId ? (
        <Deliveries key={userId} />
      ) : (
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-4">
          {userId === null ? (
            <>
              <SignInView
                title="Delivery partner sign in"
                detail="Use your normal FreshCart account. Your shop gives you a code to join."
              />
              <a href="/" className="text-sm font-medium text-[#15803D] hover:underline">
                No account yet? Create one in the store
              </a>
            </>
          ) : (
            <p role="status" className="text-sm text-stone-600">
              Loading…
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function Deliveries() {
  const [data, setData] = useState<DeliveryDashboard | null>(null);
  const [problem, setProblem] = useState('');
  const [chosenShop, setChosenShop] = useState('');
  const [chosenOrder, setChosenOrder] = useState('');
  const [tab, setTab] = useState<Tab>('all');
  const [sharing, setSharing] = useState(true);
  const [showShops, setShowShops] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [switchProblem, setSwitchProblem] = useState('');
  const [guiding, setGuiding] = useState(false);
  /** The return whose directions are open. */
  const [guidedJob, setGuidedJob] = useState('');
  /** The exchange whose new item was taken from the shop. */
  const [startedJob, setStartedJob] = useState('');
  const stopGuiding = useCallback(() => {
    setGuiding(false);
    setGuidedJob('');
  }, []);
  const mapRef = useRef<HTMLElement>(null);

  // Loads can finish out of order; one older than what is on screen is ignored.
  const loads = useRef({ started: 0, shown: 0 });
  const refresh = useCallback(async () => {
    const id = ++loads.current.started;
    try {
      const next = await loadDeliveryDashboard();
      if (id < loads.current.shown) return;
      loads.current.shown = id;
      setData(next);
      setProblem('');
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }, []);

  useEffect(() => {
    const sync = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const first = window.setTimeout(sync, 0);
    const timer = window.setInterval(sync, POLL_MS);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [refresh]);

  const carrying = [
    ...new Set(
      (data?.orders ?? [])
        .filter((order) => order.status === 'out_for_delivery' && order.picked_up_at)
        .map((order) => order.staff_id)
    ),
  ]
    .sort()
    .join(',');
  const gps = useShareLocation(carrying, sharing);

  const shop = data?.shops.find((s) => s.staff_id === chosenShop) ?? data?.shops[0];
  const orders = (data?.orders ?? []).filter((order) => order.staff_id === shop?.staff_id);
  const active = orders.filter((order) => order.status === 'out_for_delivery');
  const completed = orders.filter((order) => order.status === 'delivered');
  const jobs = (data?.returns ?? []).filter((job) => job.staff_id === shop?.staff_id);
  const openJobs = jobs.filter((job) => !job.is_done);
  const doneJobs = jobs.filter((job) => job.is_done);
  const guided = openJobs.find((job) => job.id === guidedJob);
  const selected = orders.find((order) => order.id === chosenOrder) ?? active[0] ?? orders[0];

  const shopPlace = usePlace(shop?.shop_lat, shop?.shop_lng);
  const homePlace = usePlace(selected?.lat, selected?.lng);
  // A finished order has no one on the way.
  const onTheWay = selected?.status === 'out_for_delivery';
  const personPlace = onTheWay ? gps.place : null;
  const { position } = useRoute(
    personPlace ?? shopPlace,
    onTheWay ? homePlace : null,
    selected?.customer_name ?? 'the customer'
  );

  const change = async (work: () => Promise<string | null | void>): Promise<string | null> => {
    let message: string | null = null;
    try {
      message = (await work()) ?? null;
    } catch (error) {
      message = errorMessage(error);
    }
    await refresh();
    return message;
  };

  if (!data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-4">
        <p role={problem ? 'alert' : 'status'} className="text-center text-sm text-stone-600">
          {problem || 'Loading your deliveries…'}
        </p>
        {problem && (
          <button type="button" onClick={() => void refresh()} className={PLAIN}>
            Try again
          </button>
        )}
      </div>
    );
  }
  if (!shop) {
    return (
      <JoinPage
        onJoined={async (staffId) => {
          setChosenShop(staffId);
          await refresh();
        }}
        onSignOut={signOut}
      />
    );
  }

  const shown = tab === 'all' ? orders : tab === 'active' ? active : completed;
  const shownJobs = tab === 'all' ? jobs : tab === 'active' ? openJobs : doneJobs;
  const counts = {
    all: orders.length + jobs.length,
    active: active.length + openJobs.length,
    completed: completed.length + doneJobs.length,
  };
  const earned = completed.reduce((sum, order) => sum + order.payout, 0);
  const cash = completed
    .filter((order) => order.payment_method === 'cod')
    .reduce((sum, order) => sum + order.total, 0);
  const stats = [
    { label: 'Today’s Completed', value: `${counts.completed}` },
    { label: 'Today’s Earnings', value: formatRupees(earned), color: 'text-[#15803D]' },
    { label: 'Cash for the Shop', value: formatRupees(cash) },
    { label: 'Active Queue', value: `${counts.active}` },
  ];
  const gpsText = !sharing
    ? 'GPS Paused'
    : !gps.active
      ? 'GPS Ready'
      : gps.problem
        ? 'GPS Problem'
        : gps.place
          ? 'GPS Live'
          : 'Finding GPS…';
  const done = selected?.status === 'delivered' ? 1 : progress(shopPlace, homePlace, personPlace);

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-3 py-5 sm:px-6">
      <section className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3.5">
            <span
              aria-hidden="true"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#DCFCE7] text-lg font-bold text-[#14532D]"
            >
              {shop.name.charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-x-1.5 text-[13px] text-stone-600">
                <Store className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
                <span className="font-semibold text-stone-900">{shop.shop_name}</span>· Partner:{' '}
                {shop.name}
              </p>
              <h1 className="text-2xl font-bold tracking-tight">Assigned Deliveries</h1>
            </div>
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <button
              type="button"
              aria-pressed={sharing}
              onClick={() => setSharing(!sharing)}
              className={`${PLAIN} grow`}
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${
                  gpsText === 'GPS Live'
                    ? 'bg-[#16A34A] motion-safe:animate-pulse'
                    : gps.problem
                      ? 'bg-red-600'
                      : 'bg-stone-400'
                }`}
              />
              <Radio className="h-4 w-4" aria-hidden="true" />
              {gpsText}
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={shop.online}
              disabled={switching}
              title={shop.online ? 'You get new orders' : 'You get no new orders'}
              onClick={async () => {
                setSwitching(true);
                setSwitchProblem(
                  (await change(() => setDeliveryOnline(shop.staff_id, !shop.online))) ?? ''
                );
                setSwitching(false);
              }}
              className={`${PLAIN} grow disabled:opacity-60 ${
                shop.online ? '!border-[#86EFAC] !bg-[#F0FDF4] !text-[#14532D]' : ''
              }`}
            >
              <Power className="h-4 w-4" aria-hidden="true" />
              {shop.online ? 'Online' : 'Offline'}
            </button>
            <button
              type="button"
              aria-expanded={showShops}
              onClick={() => setShowShops(!showShops)}
              className={`${PLAIN} grow`}
            >
              Switch Shop
            </button>
            <button type="button" onClick={signOut} aria-label="Sign out" className={PLAIN}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {(switchProblem || !shop.online) && (
          <p
            role={switchProblem ? 'alert' : undefined}
            className="mt-4 rounded-lg bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-900"
          >
            {switchProblem || 'You are offline, so the shop gives you no new orders.'}
          </p>
        )}

        {showShops && (
          <div className="animate-rise-in mt-4 grid gap-5 border-t border-stone-100 pt-4 md:grid-cols-2">
            <ul aria-label="Your shops" className="space-y-2">
              {data.shops.map((s) => (
                <li key={s.staff_id} className="flex gap-2">
                  <button
                    type="button"
                    aria-pressed={s === shop}
                    onClick={() => {
                      setChosenShop(s.staff_id);
                      setShowShops(false);
                    }}
                    className={`${PLAIN} min-w-0 grow !justify-start ${
                      s === shop ? '!border-[#16A34A] !bg-[#F0FDF4]' : ''
                    }`}
                  >
                    <span className="truncate">{s.shop_name}</span>
                  </button>
                  <LeaveButton
                    onLeave={() => change(() => leaveDeliveryTeam(s.staff_id))}
                    shopName={s.shop_name}
                  />
                </li>
              ))}
            </ul>
            <JoinForm
              onJoined={async (staffId) => {
                setChosenShop(staffId);
                setShowShops(false);
                await refresh();
              }}
            />
          </div>
        )}

        {gps.active && (
          <p
            role={gps.problem ? 'alert' : undefined}
            className={`mt-4 rounded-lg px-3.5 py-2.5 text-[13px] ${
              gps.problem ? 'bg-red-50 text-red-800' : 'bg-[#F0FDF4] text-[#14532D]'
            }`}
          >
            {gps.problem ||
              'Your shop and your customers can see where you are. Keep this page open: sharing stops when the screen is off or you open another app.'}
          </p>
        )}

        <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-t border-stone-100 pt-4">
          <div
            role="group"
            aria-label="Today"
            className="grid grow grid-cols-2 gap-x-8 gap-y-3 sm:flex sm:grow-0"
          >
            {stats.map(({ label, value, color = 'text-stone-900' }) => (
              <div key={label}>
                <p className="text-xs text-stone-500">{label}</p>
                <p className={`font-mono text-lg font-semibold tabular-nums ${color}`}>{value}</p>
              </div>
            ))}
          </div>
          <div
            role="group"
            aria-label="Show orders"
            className="relative grid w-full grid-cols-3 rounded-lg bg-stone-100 p-1 sm:w-auto"
          >
            <span
              aria-hidden="true"
              style={{ transform: `translateX(${TABS.findIndex(({ id }) => id === tab) * 100}%)` }}
              className="absolute inset-y-1 left-1 w-[calc((100%-8px)/3)] rounded-md bg-white shadow-xs transition-transform duration-300 ease-out motion-reduce:transition-none"
            />
            {TABS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                aria-pressed={tab === id}
                onClick={() => setTab(id)}
                className="relative whitespace-nowrap px-1 py-2 text-xs font-medium text-stone-800 sm:px-4"
              >
                {label} ({counts[id]})
              </button>
            ))}
          </div>
        </div>
      </section>

      {problem && (
        <p role="alert" className="text-sm text-red-700">
          Not up to date: {problem}
        </p>
      )}

      {selected && (
        <section ref={mapRef} aria-label="Map of the order" className={`scroll-mt-4 ${CARD}`}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#15803D]">
                Customer Place Tracking · <span className="font-mono">{selected.order_number}</span>
              </p>
              <h2 className="text-lg font-bold">{selected.customer_name ?? 'Customer'}</h2>
              <p className="break-words text-[13px] text-stone-600">{selected.address}</p>
            </div>
            <div className="flex max-w-full flex-wrap gap-2">
              {orders.length > 1 && (
                <div
                  role="group"
                  aria-label="Customer on the map"
                  className="no-scrollbar flex max-w-full overflow-x-auto rounded-lg bg-stone-100 p-1"
                >
                  {orders.map((order) => (
                    <button
                      key={order.id}
                      type="button"
                      aria-pressed={order === selected}
                      onClick={() => setChosenOrder(order.id)}
                      className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                        order === selected ? 'bg-white shadow-xs' : 'text-stone-600'
                      }`}
                    >
                      {firstName(order)}
                    </button>
                  ))}
                </div>
              )}
              {selected.customer_phone && (
                <a href={`tel:${selected.customer_phone}`} className={PLAIN}>
                  <Phone className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
                  Call
                </a>
              )}
            </div>
          </div>
          <div className="overflow-hidden rounded-xl border border-stone-200">
            <Suspense fallback={<div className="h-[320px] bg-stone-100 sm:h-[380px]" />}>
              <LiveMap
                shop={shopPlace}
                home={homePlace}
                person={personPlace}
                homeLabel="Customer"
                line={position?.line}
              >
                {selected.status === 'out_for_delivery' && (
                  <button
                    type="button"
                    onClick={() => setGuiding(true)}
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#15803D] px-3.5 text-sm font-semibold text-white hover:bg-[#166534]"
                  >
                    <Navigation className="h-4 w-4" aria-hidden="true" />
                    Directions
                  </button>
                )}
                <span className="ml-auto pr-1 text-xs font-medium text-stone-700">
                  {selected.status === 'delivered'
                    ? 'Delivered'
                    : position
                      ? `${formatDistance(position.metresLeft / 1000)} · ${formatMinutes(position.secondsLeft)}${personPlace ? '' : ' from shop'}`
                      : personPlace && homePlace
                        ? `${formatDistance(distanceKm(personPlace, homePlace))} away`
                        : homePlace
                          ? 'Pickup first'
                          : 'No pin from customer'}
                </span>
              </LiveMap>
            </Suspense>
            <ProgressBar
              done={done}
              from={shop.shop_name}
              to={selected.customer_name ?? 'Customer'}
            />
          </div>
        </section>
      )}

      {guiding && selected?.status === 'out_for_delivery' && (
        <DirectionsPage
          key={selected.id}
          order={selected}
          shopName={shop.shop_name}
          shop={shopPlace}
          home={homePlace}
          onStart={() => {
            setChosenOrder(selected.id);
            return change(() => startDelivery(selected.id));
          }}
          onEnterCode={() => {
            setTab('active');
            // After the page behind can scroll again.
            window.setTimeout(() => document.getElementById(`code-${selected.id}`)?.focus(), 150);
          }}
          onClose={stopGuiding}
        />
      )}

      {guided && (
        <DirectionsPage
          key={guided.id}
          // An exchange starts at the shop, where the new item is.
          order={{
            ...guided,
            // Any value means the new item is on the way; there is nothing to take for a return.
            picked_up_at:
              guided.kind === 'replace' && startedJob !== guided.id ? null : guided.return_number,
          }}
          shopName={shop.shop_name}
          shop={shopPlace}
          home={toPlace(guided.lat, guided.lng)}
          onStart={async () => {
            setStartedJob(guided.id);
            return null;
          }}
          onEnterCode={() => {
            setTab('active');
            window.setTimeout(() => document.getElementById(`code-${guided.id}`)?.focus(), 150);
          }}
          onClose={stopGuiding}
        />
      )}

      {shownJobs.length > 0 && (
        <section aria-labelledby="returns-title" className="space-y-3">
          <h2 id="returns-title" className="text-lg font-bold">
            Returns
          </h2>
          <ul key={tab} aria-label="Returns" className="grid items-start gap-5 lg:grid-cols-2">
            {shownJobs.map((job, index) => (
              <li
                key={job.id}
                className="animate-rise-in min-w-0"
                style={{ animationDelay: `${Math.min(index, 5) * 60}ms` }}
              >
                <ReturnJobCard
                  job={job}
                  shopName={shop.shop_name}
                  onDirections={() => setGuidedJob(job.id)}
                  onFinish={(code) => change(() => collectReturn(job.id, code))}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {shown.length === 0 ? (
        shownJobs.length === 0 && (
          <p role="status" className={`py-12 text-center text-sm text-stone-600 ${CARD}`}>
            {tab === 'completed'
              ? 'Nothing delivered yet today.'
              : 'No orders for you right now. New ones appear here by themselves.'}
          </p>
        )
      ) : (
        <ul key={tab} aria-label="Orders" className="grid items-start gap-5 lg:grid-cols-2">
          {shown.map((order, index) => (
            <li
              key={order.id}
              className="animate-rise-in min-w-0"
              style={{ animationDelay: `${Math.min(index, 5) * 60}ms` }}
            >
              <DeliveryCard
                order={order}
                shop={shop}
                onMap={order === selected}
                onShowMap={() => {
                  setChosenOrder(order.id);
                  mapRef.current?.scrollIntoView({ block: 'start' });
                }}
                onStart={() => {
                  setChosenOrder(order.id);
                  return change(() => startDelivery(order.id));
                }}
                onFinish={(code) => change(() => finishDelivery(order.id, code))}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function LeaveButton({
  shopName,
  onLeave,
}: {
  shopName: string;
  onLeave: () => Promise<string | null>;
}) {
  const [sure, setSure] = useState(false);
  const [problem, setProblem] = useState('');
  return (
    <span className="shrink-0">
      <button
        type="button"
        aria-label={`${sure ? 'Yes, leave' : 'Leave'} ${shopName}`}
        onClick={async () => {
          if (!sure) return setSure(true);
          setProblem((await onLeave()) ?? '');
          setSure(false);
        }}
        className={`${PLAIN} ${sure ? '!border-red-300 !text-red-700' : ''}`}
      >
        {sure ? 'Yes, leave' : 'Leave'}
      </button>
      {problem && (
        <span role="alert" className="mt-1 block max-w-44 text-xs text-red-700">
          {problem}
        </span>
      )}
    </span>
  );
}
