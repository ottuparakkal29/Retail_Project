import React, { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';

import { errorMessage, loadRecentSales } from '../api';
import { BILL_PAYMENTS, Sale } from '../types/inventory';
import { formatRupees } from '../utils/format';

const TIME_FORMAT = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

const ROW_CLASS =
  'grid-cols-[minmax(0,1fr)_auto_1rem] gap-x-4 px-5 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.3fr)_7rem_1rem] sm:px-6';

// Loads each time it is shown, which is whenever no bill is open.
export const RecentBills: React.FC<{ shopId: string }> = ({ shopId }) => {
  const [sales, setSales] = useState<Sale[] | null>(null);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let cancelled = false;
    loadRecentSales(shopId).then(
      (rows) => {
        if (!cancelled) setSales(rows);
      },
      (error) => {
        if (!cancelled) setProblem(errorMessage(error));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [shopId]);

  return (
    <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <h2 className="border-b border-slate-200 px-5 py-4 text-base font-semibold text-slate-900 sm:px-6">
        Recent Bills
      </h2>
      {sales?.length ? (
        <>
          <div
            aria-hidden="true"
            className={`${ROW_CLASS} hidden border-b border-slate-200 bg-slate-50 py-2.5 text-[13px] font-medium text-slate-600 sm:grid`}
          >
            <span>Customer</span>
            <span>Phone</span>
            <span>Date</span>
            <span className="text-right">Total</span>
            <span />
          </div>
          <ul className="divide-y divide-slate-200">
            {sales.map((sale) => (
              <li key={sale.id}>
                <details className="group">
                  <summary
                    className={`${ROW_CLASS} grid cursor-pointer list-none items-center py-3.5 text-sm text-slate-600 transition-colors hover:bg-slate-50 [&::-webkit-details-marker]:hidden`}
                  >
                    <span className="truncate font-semibold text-slate-900">
                      {sale.customer_name ?? 'Walk-in customer'}
                    </span>
                    <span className="col-start-1 tabular-nums sm:col-start-auto">
                      {sale.customer_phone ?? '–'}
                    </span>
                    <span className="col-start-1 tabular-nums sm:col-start-auto">
                      {TIME_FORMAT.format(new Date(sale.created_at))}
                    </span>
                    <span className="col-start-2 row-start-1 text-right font-semibold tabular-nums text-slate-900 sm:col-start-auto sm:row-start-auto">
                      {formatRupees(sale.total_rupees)}
                    </span>
                    <ChevronDown
                      className="col-start-3 row-start-1 h-4 w-4 text-slate-500 transition-transform group-open:rotate-180 sm:col-start-auto sm:row-start-auto"
                      aria-hidden="true"
                    />
                  </summary>
                  <ul className="space-y-1.5 border-t border-slate-200 bg-slate-50 px-5 py-4 text-sm text-slate-700 sm:px-6">
                    {sale.items.map((item) => (
                      <li key={item.variant_id} className="flex justify-between gap-3">
                        <span>
                          {item.quantity} × {item.name} ({item.label})
                        </span>
                        <span className="tabular-nums">
                          {formatRupees(item.quantity * item.price)}
                        </span>
                      </li>
                    ))}
                    {sale.payment_method && (
                      <li className="flex justify-between gap-3 border-t border-slate-200 pt-2">
                        <span>Paid by</span>
                        <span className="font-semibold text-slate-900">
                          {BILL_PAYMENTS.find((p) => p.value === sale.payment_method)?.label}
                        </span>
                      </li>
                    )}
                  </ul>
                </details>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p role="status" className="px-6 py-10 text-center text-sm text-slate-600">
          {problem || (sales ? 'No bills yet.' : 'Loading…')}
        </p>
      )}
    </section>
  );
};
