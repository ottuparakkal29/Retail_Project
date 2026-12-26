import React, { useEffect, useState } from 'react';

import { errorMessage, loadRecentSales } from '../api';
import { Sale } from '../types/inventory';
import { formatRupees } from '../utils/format';

const TIME_FORMAT = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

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
    <section className="rounded-lg border border-slate-200 bg-white">
      <h2 className="border-b border-slate-200 px-6 py-4 text-base font-semibold text-slate-900">
        Recent Bills
      </h2>
      {sales?.length ? (
        <ul className="divide-y divide-slate-200">
          {sales.map((sale) => (
            <li key={sale.id} className="px-6 py-3">
              <details>
                <summary className="flex cursor-pointer items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-slate-900">
                      {sale.customer_name ?? 'Walk-in customer'}
                    </span>
                    <span className="block text-xs text-slate-600">
                      {sale.customer_phone && `${sale.customer_phone} · `}
                      {TIME_FORMAT.format(new Date(sale.created_at))}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-900">
                    {formatRupees(sale.total_rupees)}
                  </span>
                </summary>
                <ul className="mt-2 space-y-1 text-xs text-slate-600">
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
                </ul>
              </details>
            </li>
          ))}
        </ul>
      ) : (
        <p role="status" className="px-6 py-10 text-center text-sm text-slate-600">
          {problem || (sales ? 'No bills yet.' : 'Loading…')}
        </p>
      )}
    </section>
  );
};
