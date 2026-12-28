import React, { useEffect, useState } from 'react';
import { Banknote, HandCoins, Search, Smartphone } from 'lucide-react';

import { errorMessage, loadSavedBills, SAVED_BILLS_LIMIT } from '../api';
import { Sale, SavedBillTotals } from '../types/inventory';
import { billNumber, formatAmount, formatBillTime } from '../utils/bill';
import { canRefund, refundedAmount } from '../utils/refund';

interface SavedBillsProps {
  shopId: string;
  /** null until they have loaded. */
  totals: SavedBillTotals | null;
  onOpen: (sale: Sale) => void;
}

const bills = (count: number) => `${count} ${count === 1 ? 'bill' : 'bills'}`;

export const SavedBills: React.FC<SavedBillsProps> = ({ shopId, totals, onOpen }) => {
  const [search, setSearch] = useState('');
  const [result, setResult] = useState<{ sales: Sale[]; problem: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(
      () => {
        loadSavedBills(shopId, search).then(
          (sales) => {
            if (!cancelled) setResult({ sales, problem: '' });
          },
          (error) => {
            if (!cancelled) setResult({ sales: [], problem: errorMessage(error) });
          }
        );
      },
      search ? 300 : 0
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [shopId, search]);

  const notRecorded = totals
    ? totals.count - totals.upi_count - totals.cash_count - (totals.unpaid_count ?? 0)
    : 0;
  const cards = [
    {
      label: 'Total Sales',
      amount: totals?.total,
      detail:
        totals &&
        `${bills(totals.count)} saved${notRecorded > 0 ? ` · payment not recorded on ${notRecorded}` : ''}${totals.refunded ? ` · ₹${formatAmount(totals.refunded)} refunded` : ''}`,
    },
    {
      label: 'GPay / UPI',
      amount: totals?.upi,
      detail: totals && bills(totals.upi_count),
      icon: <Smartphone className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />,
    },
    {
      label: 'Cash',
      amount: totals?.cash,
      detail: totals && bills(totals.cash_count),
      icon: <Banknote className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />,
    },
    {
      label: 'Sold on Credit',
      amount: totals && (totals.credit ?? 0),
      detail: totals && bills(totals.credit_count ?? 0),
      icon: <HandCoins className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />,
    },
  ];
  const sales = result?.sales ?? [];

  return (
    <div className="space-y-3.5">
      <div
        role="group"
        aria-label="Saved bill totals"
        className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4"
      >
        {cards.map(({ label, amount, detail, icon }) => (
          <div key={label} className="rounded-lg border border-slate-200 bg-white px-4 py-3.5">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
              {icon}
              {label}
            </p>
            <p className="mt-1 font-display text-xl font-bold tabular-nums text-slate-900">
              {typeof amount !== 'number' ? '–' : `₹${formatAmount(amount)}`}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">{detail}</p>
          </div>
        ))}
      </div>

      <section
        aria-label="Saved bills"
        className="overflow-hidden rounded-lg border border-slate-200 bg-white"
      >
        <div className="border-b border-slate-200 p-3.5">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search saved bills"
              placeholder="Search invoice no., customer, or phone…"
              className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/15"
            />
          </div>
        </div>
        {sales.length === 0 ? (
          <p role="status" className="px-6 py-12 text-center text-sm text-slate-600">
            {!result
              ? 'Loading…'
              : result.problem ||
                (search.trim() ? 'No bill matches this search.' : 'No bills yet.')}
          </p>
        ) : (
          <ul className="divide-y divide-slate-200">
            {sales.map((sale) => (
              <li key={sale.id}>
                <button
                  type="button"
                  onClick={() => onOpen(sale)}
                  className="flex w-full items-center justify-between gap-4 px-3.5 py-3 text-left transition-colors hover:bg-slate-50"
                >
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-mono text-[13px] font-semibold text-[#15803D]">
                        {billNumber(sale)}
                      </span>
                      {!!sale.credit_rupees && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-amber-900">
                          {sale.payment_method === 'credit'
                            ? 'Pay later'
                            : `₹${formatAmount(sale.credit_rupees)} later`}
                        </span>
                      )}
                      {sale.payment_method && sale.payment_method !== 'credit' && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                            sale.payment_method === 'cash'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-indigo-50 text-indigo-700'
                          }`}
                        >
                          {sale.payment_method === 'cash' ? 'Cash' : 'UPI'}
                        </span>
                      )}
                      {refundedAmount(sale) > 0 && (
                        <span className="rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-red-700">
                          {canRefund(sale)
                            ? `₹${formatAmount(refundedAmount(sale))} refunded`
                            : 'Refunded'}
                        </span>
                      )}
                      <span className="text-[11px] tabular-nums text-slate-500">
                        {formatBillTime(sale.created_at)}
                      </span>
                    </span>
                    <span className="mt-1 block break-words text-[13px] font-medium text-slate-900">
                      {sale.customer_name ?? 'Walk-in Customer'}
                      {sale.customer_phone && (
                        <span className="font-normal tabular-nums text-slate-600">
                          {' '}
                          · {sale.customer_phone}
                        </span>
                      )}
                    </span>
                    <span className="block text-[11px] tabular-nums text-slate-500">
                      {sale.items.length} {sale.items.length === 1 ? 'item' : 'items'} ·{' '}
                      {sale.unit_count} {sale.unit_count === 1 ? 'unit' : 'units'}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-display text-base font-bold tabular-nums text-slate-900">
                      ₹{formatAmount(sale.total_rupees)}
                    </span>
                    <span className="block text-[11px] text-slate-500">View Receipt</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {sales.length === SAVED_BILLS_LIMIT && (
        <p className="text-center text-[13px] text-slate-600">
          Only the latest {SAVED_BILLS_LIMIT} bills are shown. Search to find an older one.
        </p>
      )}
    </div>
  );
};
