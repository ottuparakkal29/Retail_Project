import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, PackageOpen, Search } from 'lucide-react';

import { isOpenOrder, Order } from '@/lib/orders';
import { MyReturns } from '@/lib/returns';

import { loadCatalog } from '../data/catalog';
import { formatRupees } from '../data/mockStoreData';
import { Catalog } from '../types/store';
import { MyOrderCard } from './MyOrderCard';
import { TrackingPage } from './TrackingPage';

interface MyOrdersPageProps {
  /** null until they have loaded. They update by themselves. */
  orders: Order[] | null;
  returns: MyReturns;
  /** For the products' photos. It has only the open shop's. */
  catalog: Catalog;
  shopName: string;
  onChanged: () => Promise<void>;
  /** Called when the page has finished sliding away. */
  onClose: () => void;
}

type Tab = 'active' | 'past';

const LEAVE_MS = 220;
/** Marks the browser history entry of this page, so that Back closes it. */
const HISTORY_KEY = 'freshcartMyOrders';

function matches(order: Order, search: string): boolean {
  return [
    order.order_number,
    order.business_profiles?.business_name,
    ...order.order_items.map((item) => item.product_name),
  ].some((text) => text?.toLowerCase().includes(search));
}

export function MyOrdersPage({
  orders,
  returns,
  catalog,
  shopName,
  onChanged,
  onClose,
}: MyOrdersPageProps) {
  const [chosenTab, setTab] = useState<Tab | null>(null);
  const [searchText, setSearchText] = useState('');
  const [leaving, setLeaving] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const backRef = useRef<HTMLButtonElement>(null);
  const search = searchText.trim().toLowerCase();

  // The live map lies over this page and has its own history entry.
  const [trackedId, setTrackedId] = useState<string | null>(null);
  const [closingMap, setClosingMap] = useState(false);
  const mapOpen = useRef(false);

  const leave = useCallback(() => {
    if (!mapOpen.current) return setLeaving(true);
    mapOpen.current = false;
    setClosingMap(true);
  }, []);

  const track = useCallback((id: string) => {
    window.history.pushState({ ...window.history.state, [HISTORY_KEY]: true }, '');
    mapOpen.current = true;
    setClosingMap(false);
    setTrackedId(id);
  }, []);

  useEffect(() => {
    if (!closingMap) return;
    const timer = window.setTimeout(() => setTrackedId(null), LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [closingMap]);

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(onClose, LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [leaving, onClose]);

  // The browser's or phone's Back button closes this page instead of leaving the shop.
  useEffect(() => {
    if (!window.history.state?.[HISTORY_KEY])
      window.history.pushState({ ...window.history.state, [HISTORY_KEY]: true }, '');
    window.addEventListener('popstate', leave);
    return () => window.removeEventListener('popstate', leave);
  }, [leave]);

  const goBack = useCallback(() => {
    // The map closes when the history entry goes, so that one press never closes both.
    if (mapOpen.current) return window.history.back();
    leave();
    if (window.history.state?.[HISTORY_KEY]) window.history.back();
  }, [leave]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') goBack();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [goBack]);

  // The shop behind must not scroll along.
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    backRef.current?.focus();
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  // Orders from the customer's other shops need those shops' photos too.
  const [everyShop, setEveryShop] = useState<Catalog | null>(null);
  const hasOthers = !!orders?.some((order) => order.business_profiles?.business_name !== shopName);
  useEffect(() => {
    if (!hasOthers) return;
    let cancelled = false;
    loadCatalog().then(
      (loaded) => {
        if (!cancelled) setEveryShop(loaded);
      },
      // The orders are readable without them.
      () => {}
    );
    return () => {
      cancelled = true;
    };
  }, [hasOthers]);

  const photos = useMemo(
    () =>
      new Map(
        (everyShop ?? catalog).products.flatMap((product) =>
          product.variants.map((variant) => [variant.id, product.imageUrl] as const)
        )
      ),
    [catalog, everyShop]
  );

  const all = orders ?? [];
  const tracked = all.find((order) => order.id === trackedId);
  const open = all.filter(isOpenOrder);
  // An order that finishes while the page is open stays where the customer is watching it.
  const tabOf = (order: Order): Tab =>
    isOpenOrder(order) || Date.parse(order.updated_at) > openedAt ? 'active' : 'past';
  const tab =
    chosenTab ?? (all.length === 0 || all.some((o) => tabOf(o) === 'active') ? 'active' : 'past');
  const found = search ? all.filter((order) => matches(order, search)) : all;
  const shown = found.filter((order) => tabOf(order) === tab);

  const kpis = [
    { label: 'Active Orders', value: open.length, detail: 'Not finished yet' },
    {
      label: 'On the Way',
      value: open.filter((o) => o.status === 'out_for_delivery' || o.status === 'ready_for_pickup')
        .length,
      detail: 'Coming to you or ready to collect',
      color: 'text-emerald-600',
    },
    {
      label: 'Completed',
      value: all.filter((o) => o.status === 'delivered').length,
      detail: 'Delivered or collected',
    },
    {
      label: 'Cash to Pay',
      value: formatRupees(open.reduce((sum, order) => sum + order.total_amount, 0)),
      detail: `For ${open.length} active ${open.length === 1 ? 'order' : 'orders'}`,
    },
  ];

  const tabs: { id: Tab; label: string }[] = [
    { id: 'active', label: 'Active' },
    { id: 'past', label: 'Past' },
  ];

  const emptyText = !orders
    ? 'Loading your orders…'
    : search
      ? `No ${tab} orders match “${searchText.trim()}”.`
      : all.length === 0
        ? 'You have not ordered anything yet.'
        : tab === 'active'
          ? 'No active orders right now.'
          : 'No past orders yet.';

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="my-orders-title"
        className={`fixed inset-0 z-50 overflow-y-auto overflow-x-hidden overscroll-contain bg-[#FAFAF9] [--font-mono:var(--font-sans)] ${
          leaving ? 'animate-page-leave pointer-events-none' : 'animate-page-enter'
        }`}
      >
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center px-4 py-3">
            <button
              ref={backRef}
              type="button"
              onClick={goBack}
              className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-emerald-50 hover:text-emerald-800"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to shop
            </button>
          </div>
        </header>

        <main className="mx-auto max-w-5xl space-y-6 px-4 pb-16 pt-6">
          <div className="animate-rise-in">
            <h1
              id="my-orders-title"
              className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
            >
              My Orders
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Follow every order from the shop to your door. This page updates by itself.
            </p>
          </div>

          <div
            role="group"
            aria-label="Order summary"
            style={{ animationDelay: '60ms' }}
            className="animate-rise-in grid grid-cols-2 rounded-xl border border-slate-200 bg-white lg:grid-cols-4"
          >
            {kpis.map(({ label, value, detail, color = 'text-slate-900' }, index) => (
              <div
                key={label}
                className={`border-slate-200 px-4 py-4 sm:px-5 ${index % 2 ? 'border-l' : ''} ${
                  index > 1 ? 'border-t lg:border-t-0' : ''
                } ${index === 2 ? 'lg:border-l' : ''}`}
              >
                <p className="text-xs font-medium text-slate-500">{label}</p>
                <p
                  className={`mt-1.5 font-display text-2xl font-bold tracking-tight tabular-nums ${color}`}
                >
                  {orders ? value : '–'}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">{detail}</p>
              </div>
            ))}
          </div>

          <div
            style={{ animationDelay: '120ms' }}
            className="animate-rise-in flex flex-wrap items-center justify-between gap-3"
          >
            <div
              role="group"
              aria-label="Show orders"
              className="relative grid grid-cols-2 rounded-lg border border-slate-200 bg-slate-100/80 p-0.5"
            >
              <span
                aria-hidden="true"
                className={`absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded-md bg-white shadow-xs transition-transform duration-300 ease-out motion-reduce:transition-none ${
                  tab === 'past' ? 'translate-x-full' : ''
                }`}
              />
              {tabs.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={tab === id}
                  onClick={() => setTab(id)}
                  className={`relative whitespace-nowrap px-5 py-2 text-xs font-semibold transition-colors ${
                    tab === id ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}{' '}
                  <span className="tabular-nums">
                    ({found.filter((order) => tabOf(order) === id).length})
                  </span>
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-80">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                aria-label="Search my orders"
                placeholder="Search order ID, shop, or item…"
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
              />
            </div>
          </div>

          {shown.length === 0 ? (
            <div
              key={tab}
              role="status"
              className="animate-rise-in rounded-xl border border-slate-200 bg-white px-6 py-14 text-center text-sm text-slate-600"
            >
              <PackageOpen className="mx-auto mb-3 h-8 w-8 text-emerald-600" aria-hidden="true" />
              {emptyText}
            </div>
          ) : (
            // A new list for each tab, so that its cards rise in again.
            <ul key={tab} aria-label="My orders" className="space-y-5">
              {shown.map((order, index) => (
                <li
                  key={order.id}
                  className="animate-rise-in"
                  style={{ animationDelay: `${Math.min(index, 5) * 70 + 120}ms` }}
                >
                  <MyOrderCard
                    order={order}
                    returns={returns}
                    photos={photos}
                    onChanged={onChanged}
                    onTrack={() => track(order.id)}
                  />
                </li>
              ))}
            </ul>
          )}
        </main>
      </div>
      {tracked && <TrackingPage order={tracked} leaving={closingMap} onBack={goBack} />}
    </>
  );
}
