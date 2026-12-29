import React, { useCallback, useEffect, useState } from 'react';
import { Search } from 'lucide-react';

import { errorMessage, StockChange } from '../../api';
import { loadPurchases, Purchase, PURCHASES_LIMIT, PurchaseTotals } from '../../purchasesApi';
import { ToastMessage } from '../../types/inventory';
import { formatAmount } from '../../utils/bill';
import { formatBillDate, PurchaseDialog, PurchaseStatus } from './PurchaseDialog';

interface PurchaseListProps {
  shopId: string;
  initialSearch: string;
  /** null until they have loaded. */
  totals: PurchaseTotals | null;
  onChanged: () => void;
  onStockChanged: (changes: StockChange[]) => void;
  onToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

const bills = (count: number) => `${count} ${count === 1 ? 'bill' : 'bills'}`;

export const PurchaseList: React.FC<PurchaseListProps> = ({
  shopId,
  initialSearch,
  totals,
  onChanged,
  onStockChanged,
  onToast,
}) => {
  const [search, setSearch] = useState(initialSearch);
  const [dueOnly, setDueOnly] = useState(false);
  const [result, setResult] = useState<{ purchases: Purchase[]; problem: string } | null>(null);
  const [version, setVersion] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(
      () => {
        loadPurchases(shopId, search, dueOnly).then(
          (purchases) => {
            if (!cancelled) setResult({ purchases, problem: '' });
          },
          (error) => {
            if (!cancelled) setResult({ purchases: [], problem: errorMessage(error) });
          }
        );
      },
      search ? 300 : 0
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [shopId, search, dueOnly, version]);

  const purchases = result?.purchases ?? [];
  const opened = purchases.find((purchase) => purchase.id === openId);
  const close = useCallback(() => setOpenId(null), []);
  const cards = [
    {
      label: 'Bought This Month',
      amount: totals?.month_total,
      detail: totals && bills(totals.month_count),
    },
    { label: 'GST You Paid This Month', amount: totals?.month_gst, detail: 'Inside the total' },
    {
      label: 'To Pay Suppliers',
      amount: totals?.due_total,
      detail: totals && (totals.due_count > 0 ? bills(totals.due_count) : 'Everything is paid'),
    },
  ];

  return (
    <div className="space-y-3.5">
      <div role="group" aria-label="Purchase totals" className="grid gap-3.5 sm:grid-cols-3">
        {cards.map(({ label, amount, detail }) => (
          <div key={label} className="rounded-lg border border-slate-200 bg-white px-4 py-3.5">
            <p className="text-xs font-medium text-slate-600">{label}</p>
            <p className="mt-1 font-display text-xl font-bold tabular-nums text-slate-900">
              {amount === undefined ? '–' : `₹${formatAmount(amount)}`}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">{detail}</p>
          </div>
        ))}
      </div>

      <section
        aria-label="Purchase bills"
        className="overflow-hidden rounded-lg border border-slate-200 bg-white"
      >
        <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-200 p-3.5">
          <div className="relative min-w-56 max-w-md flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search purchases"
              placeholder="Search supplier or bill number…"
              className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/15"
            />
          </div>
          <button
            type="button"
            aria-pressed={dueOnly}
            onClick={() => setDueOnly(!dueOnly)}
            className={`rounded-md border px-3 py-2 text-xs font-semibold transition-colors ${
              dueOnly
                ? 'border-[#15803D] bg-[#F0FDF4] text-[#15803D]'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Only to pay
          </button>
        </div>
        {purchases.length === 0 ? (
          <p role="status" className="px-6 py-12 text-center text-sm text-slate-600">
            {!result
              ? 'Loading…'
              : result.problem ||
                (search.trim()
                  ? 'No purchase matches this search.'
                  : dueOnly
                    ? 'You have nothing to pay.'
                    : 'No purchases yet.')}
          </p>
        ) : (
          <ul className="divide-y divide-slate-200">
            {purchases.map((purchase) => (
              <li key={purchase.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(purchase.id)}
                  className="flex w-full items-center justify-between gap-4 px-3.5 py-3 text-left transition-colors hover:bg-slate-50"
                >
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="break-words text-[13px] font-semibold text-slate-900">
                        {purchase.supplier_name}
                      </span>
                      <PurchaseStatus purchase={purchase} />
                    </span>
                    <span className="mt-1 block text-[11px] tabular-nums text-slate-500">
                      {formatBillDate(purchase.bill_date)}
                      {purchase.bill_number && ` · Bill ${purchase.bill_number}`} ·{' '}
                      {purchase.unit_count} {purchase.unit_count === 1 ? 'unit' : 'units'}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 font-display text-base font-bold tabular-nums ${
                      purchase.cancelled_at ? 'text-slate-400 line-through' : 'text-slate-900'
                    }`}
                  >
                    ₹{formatAmount(purchase.total_rupees)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {purchases.length === PURCHASES_LIMIT && (
        <p className="text-center text-[13px] text-slate-600">
          Only the latest {PURCHASES_LIMIT} are shown. Search to find an older one.
        </p>
      )}
      {opened && (
        <PurchaseDialog
          key={opened.id}
          purchase={opened}
          onClose={close}
          onStockChanged={onStockChanged}
          onChanged={(title) => {
            onToast({ type: 'success', title, description: opened.supplier_name });
            setVersion((before) => before + 1);
            onChanged();
          }}
        />
      )}
    </div>
  );
};
