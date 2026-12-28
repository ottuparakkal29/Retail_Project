import React, { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';

import { DeliveryPerson } from '@/lib/delivery';
import { isOpenOrder, Order, ShopOrders } from '@/lib/orders';

import { Product, ProductVariant } from '../types/inventory';
import { formatRupees } from '../utils/format';
import { OrderActions, OrderCard, StockInfo } from './OrderCard';

interface OrdersViewProps extends OrderActions {
  /** null until they have loaded. */
  shopOrders: ShopOrders | null;
  /** Set when loading failed and there is nothing to show. */
  problem: string;
  products: Product[];
  variants: ProductVariant[];
  people: DeliveryPerson[];
}

type Tab = 'incoming' | 'pending' | 'completed';

const TABS: { id: Tab; label: string; empty: string }[] = [
  {
    id: 'incoming',
    label: 'Incoming',
    empty: 'No new orders. They appear here by themselves.',
  },
  { id: 'pending', label: 'Pending', empty: 'No orders in progress.' },
  { id: 'completed', label: 'Completed', empty: 'No finished orders yet.' },
];

/** How long a card that changed tabs stays: a moment to see the new step, then it slides away. */
const LEAVE_MS = 1100;

function tabOf(order: Order): Tab {
  if (order.status === 'pending') return 'incoming';
  return isOpenOrder(order) ? 'pending' : 'completed';
}

const placesOf = (orders: Order[]) => new Map(orders.map((order) => [order.id, tabOf(order)]));

function matches(order: Order, search: string): boolean {
  return [
    order.order_number,
    order.customer_name,
    order.customer_phone,
    ...order.order_items.map((item) => item.product_name),
  ].some((text) => text?.toLowerCase().includes(search));
}

export const OrdersView: React.FC<OrdersViewProps> = ({
  shopOrders,
  problem,
  products,
  variants,
  people,
  onAssign,
  onSetStatus,
  onConfirmDelivery,
}) => {
  const [tab, setTab] = useState<Tab>('incoming');
  const [searchText, setSearchText] = useState('');
  const search = searchText.trim().toLowerCase();

  const stock = useMemo(() => {
    const images = new Map(products.map((product) => [product.id, product.image_url]));
    return new Map<string, StockInfo>(
      variants.map((variant) => [
        variant.id,
        { sku: variant.sku, image: images.get(variant.product_id) },
      ])
    );
  }, [products, variants]);

  const orders = useMemo(() => shopOrders?.orders ?? [], [shopOrders]);
  // The tab each card is still shown in. It follows the order's own tab a moment later.
  const [places, setPlaces] = useState(() => placesOf(orders));
  useEffect(() => {
    if (orders.every((order) => places.get(order.id) === tabOf(order))) return;
    const isLeaving = orders.some(
      (order) => (places.get(order.id) ?? tabOf(order)) !== tabOf(order)
    );
    const timer = window.setTimeout(() => setPlaces(placesOf(orders)), isLeaving ? LEAVE_MS : 0);
    return () => window.clearTimeout(timer);
  }, [orders, places]);

  const finishedCount = shopOrders?.finishedCount ?? 0;
  const openOrders = orders.filter(isOpenOrder);
  const incoming = openOrders.filter((order) => order.status === 'pending').length;
  const openValue = openOrders.reduce((sum, order) => sum + order.total_amount, 0);

  const found = search ? orders.filter((order) => matches(order, search)) : orders;
  const shown = found.filter((order) => (places.get(order.id) ?? tabOf(order)) === tab);
  const countIn = (id: Tab) =>
    id === 'completed' && !search
      ? finishedCount
      : found.filter((order) => tabOf(order) === id).length;
  const listedFinished = orders.length - openOrders.length;

  const emptyText = () => {
    if (!shopOrders) return problem || 'Loading orders…';
    const { label, empty } = TABS.find((t) => t.id === tab)!;
    return search ? `No ${label.toLowerCase()} orders match “${searchText.trim()}”.` : empty;
  };

  const kpis = [
    {
      label: 'Incoming Orders',
      value: incoming,
      detail: 'Waiting for you to accept',
    },
    {
      label: 'Pending in Transit',
      value: openOrders.length - incoming,
      detail: 'Accepted, packing, or on the way',
      color: 'text-emerald-600',
    },
    {
      label: 'Completed',
      value: shopOrders?.deliveredCount ?? 0,
      detail: 'Delivered or collected',
    },
    {
      label: 'Order Value',
      value: formatRupees(openValue),
      detail: `Across ${openOrders.length} active ${openOrders.length === 1 ? 'order' : 'orders'}`,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="animate-rise-in">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Orders</h1>
        <p className="mt-1 text-sm text-slate-600">
          Track every order from placement through packing, dispatch, and doorstep delivery.
        </p>
      </div>

      <div
        role="group"
        aria-label="Order summary"
        style={{ animationDelay: '60ms' }}
        className="animate-rise-in grid grid-cols-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white lg:grid-cols-4 lg:divide-x lg:divide-y-0"
      >
        {kpis.map(({ label, value, detail, color = 'text-slate-900' }, index) => (
          <div
            key={label}
            className={`px-4 py-4 sm:px-5 ${index % 2 ? 'border-l border-slate-200 lg:border-l-0' : ''}`}
          >
            <p className="text-xs font-medium text-slate-500">{label}</p>
            <p
              className={`mt-1.5 font-display text-2xl font-bold tracking-tight tabular-nums ${color}`}
            >
              {shopOrders ? value : '–'}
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
          className="relative grid w-full grid-cols-3 rounded-md border border-slate-200 bg-slate-100/80 p-0.5 sm:w-auto"
        >
          <span
            aria-hidden
            style={{ transform: `translateX(${TABS.findIndex(({ id }) => id === tab) * 100}%)` }}
            className="absolute inset-y-0.5 left-0.5 w-[calc((100%-4px)/3)] rounded bg-white shadow-xs transition-transform duration-300 ease-out motion-reduce:transition-none"
          />
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => {
                setTab(id);
                setPlaces(placesOf(orders));
              }}
              className={`relative whitespace-nowrap rounded px-1 py-2 text-xs font-medium transition-colors sm:px-4 ${
                tab === id ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label} <span className="tabular-nums">({countIn(id)})</span>
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            aria-label="Search orders"
            placeholder="Search order ID, customer, or item…"
            className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
          />
        </div>
      </div>

      {shown.length === 0 ? (
        <p
          key={tab}
          role="status"
          className="animate-rise-in rounded-lg border border-slate-200 bg-white px-6 py-12 text-center text-sm text-slate-600"
        >
          {emptyText()}
        </p>
      ) : (
        // A new list for each tab, so that its cards rise in again.
        <ul key={tab} aria-label="Orders">
          {shown.map((order, index) => {
            const leaving = tabOf(order) !== tab;
            return (
              <li
                key={order.id}
                inert={leaving}
                className={`grid transition-[grid-template-rows,opacity] ease-in-out motion-reduce:transition-none ${
                  leaving
                    ? 'grid-rows-[0fr] opacity-0 delay-700 duration-300'
                    : 'grid-rows-[1fr] opacity-100'
                }`}
              >
                <div className="min-h-0 overflow-hidden">
                  <div
                    style={{ animationDelay: `${Math.min(index, 5) * 60}ms` }}
                    className="animate-rise-in pb-5"
                  >
                    <OrderCard
                      order={order}
                      stock={stock}
                      people={people}
                      onAssign={onAssign}
                      onSetStatus={onSetStatus}
                      onConfirmDelivery={onConfirmDelivery}
                    />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {tab === 'completed' && finishedCount > listedFinished && (
        <p className="text-center text-[13px] text-slate-600">
          Only the latest {listedFinished} of {finishedCount} finished orders are listed and
          searched here.
        </p>
      )}
    </div>
  );
};
