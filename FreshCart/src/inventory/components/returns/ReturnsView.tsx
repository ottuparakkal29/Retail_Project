import React, { useMemo, useState } from 'react';
import { CalendarDays, RotateCcw } from 'lucide-react';

import { DeliveryPerson } from '@/lib/delivery';
import {
  isOpenReturn,
  setReturnDays,
  ShopReturn,
  ShopReturns,
  useReturnPhotos,
} from '@/lib/returns';

import { errorMessage, StockChange } from '../../api';
import { Product, ProductVariant, ToastMessage } from '../../types/inventory';
import { formatRupees } from '../../utils/format';
import { StockInfo } from '../OrderCard';
import { CARD, count } from '../team/styles';
import { ReturnCard } from './ReturnCard';
import { ReturnRefundDialog } from './ReturnRefundDialog';

interface ReturnsViewProps {
  /** null until they have loaded. */
  shopReturns: ShopReturns | null;
  problem: string;
  products: Product[];
  variants: ProductVariant[];
  people: DeliveryPerson[];
  onRefresh: () => Promise<void>;
  onStockChanged: (changes: StockChange[]) => void;
  onToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

type Tab = 'new' | 'open' | 'done';
const TABS: { id: Tab; label: string; empty: string }[] = [
  { id: 'new', label: 'New', empty: 'No new requests. They appear here by themselves.' },
  { id: 'open', label: 'In progress', empty: 'Nothing to collect or pay right now.' },
  { id: 'done', label: 'Finished', empty: 'No finished returns yet.' },
];
const DAY_CHOICES = [1, 2, 3, 5, 7, 10, 15, 30];

const tabOf = (item: ShopReturn): Tab =>
  item.status === 'requested' ? 'new' : isOpenReturn(item) ? 'open' : 'done';

const isThisMonth = (time?: string) => {
  if (!time) return false;
  const date = new Date(time);
  const now = new Date();
  return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
};

/** Items that customers of online orders send back. */
export const ReturnsView: React.FC<ReturnsViewProps> = ({
  shopReturns,
  problem,
  products,
  variants,
  people,
  onRefresh,
  onStockChanged,
  onToast,
}) => {
  const returns = useMemo(() => shopReturns?.returns ?? [], [shopReturns]);
  const [chosenTab, setTab] = useState<Tab | null>(null);
  const [refundingId, setRefundingId] = useState<string | null>(null);
  const [savingDays, setSavingDays] = useState<number | null>(null);
  const links = useReturnPhotos(
    useMemo(() => returns.filter(isOpenReturn).flatMap(({ photos }) => photos), [returns])
  );
  const doneLinks = useReturnPhotos(
    useMemo(
      () =>
        chosenTab === 'done'
          ? returns.filter((item) => !isOpenReturn(item)).flatMap(({ photos }) => photos)
          : [],
      [returns, chosenTab]
    )
  );

  const stock = useMemo(() => {
    const images = new Map(products.map((product) => [product.id, product.image_url]));
    return new Map<string, StockInfo>(
      variants.map(({ id, sku, product_id }) => [id, { sku, image: images.get(product_id) }])
    );
  }, [products, variants]);

  const inTab = (id: Tab) => returns.filter((item) => tabOf(item) === id);
  const tab = chosenTab ?? (inTab('new').length === 0 && inTab('open').length > 0 ? 'open' : 'new');
  const shown = inTab(tab);
  const refunding = returns.find(({ id }) => id === refundingId);
  const due = returns.filter((item) => item.kind === 'refund' && tabOf(item) === 'open');
  const sum = (list: ShopReturn[]) => list.reduce((total, { amount }) => total + (amount ?? 0), 0);
  const paid = returns.filter(
    (item) => item.refund_number && isThisMonth(item.step_times.completed)
  );

  const kpis = [
    { label: 'New Requests', value: inTab('new').length, detail: 'Waiting for your answer' },
    {
      label: 'In Progress',
      value: inTab('open').length,
      detail: 'To collect, exchange or pay',
      color: 'text-emerald-600',
    },
    { label: 'Money to Give', value: formatRupees(sum(due)), detail: count(due.length, 'refund') },
    {
      label: 'Given Back',
      value: formatRupees(sum(paid)),
      detail: `${count(paid.length, 'refund')} this month`,
    },
  ];

  const handleDays = async (days: number) => {
    setSavingDays(days);
    try {
      await setReturnDays(days);
      await onRefresh();
      onToast({
        type: 'success',
        title: 'Saved',
        description: days
          ? `Customers can return for ${count(days, 'day')}.`
          : 'Customers cannot return online orders.',
      });
    } catch (error) {
      onToast({ type: 'error', title: 'Not saved', description: errorMessage(error) });
    }
    setSavingDays(null);
  };

  const days = savingDays ?? shopReturns?.days ?? 0;
  const dayChoices = [...new Set([...DAY_CHOICES, days])].filter(Boolean).sort((a, b) => a - b);

  return (
    <div className="space-y-6">
      <div className="animate-rise-in flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Returns</h1>
          <p className="mt-1 text-sm text-slate-600">
            Items customers send back from online orders: give the money back or a new item.
          </p>
        </div>
        {shopReturns && (
          <label
            className={`${CARD} flex items-center gap-3 px-4 py-2.5 text-[13px] text-slate-600`}
          >
            <CalendarDays className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
            Customers can return for
            <select
              value={days}
              disabled={savingDays !== null}
              onChange={(e) => void handleDays(Number(e.target.value))}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm font-semibold text-slate-900 focus:border-[#15803D] focus:outline-none focus:ring-4 focus:ring-[#16A34A]/15"
            >
              <option value={0}>No returns</option>
              {dayChoices.map((choice) => (
                <option key={choice} value={choice}>
                  {count(choice, 'day')}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div
        role="group"
        aria-label="Return summary"
        style={{ animationDelay: '60ms' }}
        className={`animate-rise-in grid grid-cols-2 lg:grid-cols-4 ${CARD}`}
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
              {shopReturns ? value : '–'}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">{detail}</p>
          </div>
        ))}
      </div>

      <div
        role="group"
        aria-label="Show returns"
        style={{ animationDelay: '120ms' }}
        className="animate-rise-in relative grid w-full grid-cols-3 rounded-xl border border-slate-200 bg-slate-100/80 p-0.5 sm:w-fit"
      >
        <span
          aria-hidden
          style={{ transform: `translateX(${TABS.findIndex(({ id }) => id === tab) * 100}%)` }}
          className="absolute inset-y-0.5 left-0.5 w-[calc((100%-4px)/3)] rounded-[10px] bg-white shadow-xs transition-transform duration-300 ease-out motion-reduce:transition-none"
        />
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className={`relative whitespace-nowrap px-1 py-2.5 text-xs font-semibold transition-colors sm:px-6 ${
              tab === id ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label} <span className="tabular-nums">({inTab(id).length})</span>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div
          key={tab}
          role="status"
          className={`animate-rise-in px-6 py-14 text-center text-sm text-slate-600 ${CARD}`}
        >
          <RotateCcw className="mx-auto mb-3 h-8 w-8 text-emerald-600" aria-hidden="true" />
          {shopReturns ? TABS.find(({ id }) => id === tab)!.empty : problem || 'Loading returns…'}
        </div>
      ) : (
        // A new list for each tab, so that its cards rise in again.
        <ul key={tab} aria-label="Returns" className="space-y-5">
          {shown.map((item, index) => (
            <li
              key={item.id}
              className="animate-rise-in"
              style={{ animationDelay: `${Math.min(index, 5) * 60}ms` }}
            >
              <ReturnCard
                item={item}
                stock={stock}
                people={people}
                links={isOpenReturn(item) ? links : doneLinks}
                onChanged={async (changes) => {
                  onStockChanged(changes);
                  await onRefresh();
                }}
                onRefund={() => setRefundingId(item.id)}
              />
            </li>
          ))}
        </ul>
      )}

      {refunding && (
        <ReturnRefundDialog
          item={refunding}
          onClose={() => setRefundingId(null)}
          onProblem={() => void onRefresh()}
          onRefunded={(changes) => {
            onStockChanged(changes);
            void onRefresh();
            onToast({
              type: 'success',
              title: 'Refund saved',
              description: `${formatRupees(refunding.amount ?? 0)} to ${refunding.customer_name ?? 'the customer'}`,
            });
          }}
        />
      )}
    </div>
  );
};
