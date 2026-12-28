import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { loadTransactions } from '../../analytics/api';
import { buildRealProfit } from '../../analytics/buildRealProfit';
import type { Transaction } from '../../analytics/types';
import { errorMessage } from '../../api';
import { Expense, loadExpenses } from '../../expensesApi';
import type { Product, ProductVariant } from '../../types/inventory';
import { monthLabel } from '../../utils/expense';
import { formatRupees } from '../../utils/format';
import { round } from '../../utils/gst';
import { LoadProblem, StatCard } from './StatCard';

interface ProfitLossProps {
  shopId: string;
  products: Product[];
  variants: ProductVariant[];
  month: string;
}

/** The same figures as Real Profit in Analytics. */
export const ProfitLoss: React.FC<ProfitLossProps> = ({ shopId, products, variants, month }) => {
  const [data, setData] = useState<{ transactions: Transaction[]; expenses: Expense[] } | null>(
    null
  );
  const [problem, setProblem] = useState('');
  const refresh = useCallback(
    () =>
      Promise.all([loadTransactions(shopId), loadExpenses(shopId)]).then(
        ([transactions, expenses]) => {
          setData({ transactions, expenses });
          setProblem('');
        },
        (error) => setProblem(errorMessage(error))
      ),
    [shopId]
  );
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const report = useMemo(
    () => data && buildRealProfit(data.transactions, data.expenses, products, variants, month),
    [data, products, variants, month]
  );
  if (!report)
    return problem ? (
      <div className="mt-5">
        <LoadProblem what="Profit and loss" problem={problem} onRetry={() => void refresh()} />
      </div>
    ) : (
      <p role="status" className="py-12 text-center text-sm text-[#78716C]">
        Loading…
      </p>
    );

  const revenue = round(report.sales + report.fees);
  const spent = round(report.cost + report.expenseTotal);
  const salary = report.expenses.find(({ category }) => category === 'Salary')?.amount ?? 0;
  const isLoss = report.profit < 0;
  const margin = revenue > 0 ? Math.round((report.profit / revenue) * 100) : 0;
  const costs = [
    { category: 'Items Sold (buying price)', amount: report.cost },
    ...report.expenses.map(({ category, amount }) => ({
      category: category === 'Salary' ? 'Staff Salary' : category,
      amount,
    })),
  ]
    .filter(({ amount }) => amount > 0)
    .sort((a, b) => b.amount - a.amount);

  return (
    <section aria-label="Profit and loss" className="mt-5 space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Total Revenue"
          value={formatRupees(revenue)}
          detail="Sales before GST, after refunds"
          tone="paid"
        />
        <StatCard
          label="Total Expenses"
          value={formatRupees(spent)}
          detail={`Includes ${formatRupees(salary)} Staff Salary`}
        />
        <StatCard
          label={isLoss ? 'Net Loss' : 'Net Profit'}
          value={formatRupees(Math.abs(report.profit))}
          detail={isLoss ? 'More was spent than earned' : `${margin}% profit margin`}
          tone={isLoss ? 'red' : 'green'}
        />
      </div>
      {report.unknownAmount !== 0 && (
        <p className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E]">
          {formatRupees(report.unknownAmount)} of sales is not counted here, because those items
          have no buying price. Add it in Inventory to see your full profit.
        </p>
      )}
      <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 sm:p-6">
        <h2 className="text-base font-bold">Expense Breakdown</h2>
        <p className="mt-0.5 text-xs text-[#78716C]">
          {monthLabel(month)}. A salary counts in the month you pay it.
        </p>
        {costs.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#78716C]">No expenses in this month.</p>
        ) : (
          <ul className="mt-5 space-y-4">
            {costs.map(({ category, amount }) => {
              const percent = Math.round((amount / spent) * 100);
              const isSalary = category === 'Staff Salary';
              return (
                <li key={category}>
                  <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
                    <span
                      className={`min-w-0 break-words font-semibold ${isSalary ? 'text-[#15803D]' : ''}`}
                    >
                      {category}
                    </span>
                    <span className="whitespace-nowrap font-mono font-bold tabular-nums">
                      {formatRupees(amount)}{' '}
                      <span className="font-normal text-[#78716C]">({percent}%)</span>
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#F5F5F4]">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        isSalary ? 'bg-[#15803D]' : 'bg-[#86EFAC]'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(4, percent))}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
};
