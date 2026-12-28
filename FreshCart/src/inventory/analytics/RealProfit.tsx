import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';

import { errorMessage } from '../api';
import type { Expense } from '../expensesApi';
import type { Product, ProductVariant, ToastMessage } from '../types/inventory';
import { monthLabel, monthOf } from '../utils/expense';
import { formatRupees } from '../utils/format';
import { buildRealProfit, exportRealProfit, statementLines } from './buildRealProfit';
import type { Transaction } from './types';

interface RealProfitProps {
  /** Every sale and expense the shop has had. */
  transactions: Transaction[];
  expenses: Expense[];
  products: Product[];
  variants: ProductVariant[];
  shopName: string;
  onOpenExpenses: () => void;
  onOpenInventory: () => void;
  onToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

const signed = (amount: number) => `${amount < 0 ? '-' : ''}${formatRupees(Math.abs(amount))}`;

/** What is left in a month after the items, rent, salaries and everything else are paid. */
export function RealProfit({
  transactions,
  expenses,
  products,
  variants,
  shopName,
  onOpenExpenses,
  onOpenInventory,
  onToast,
}: RealProfitProps) {
  const [chosen, setChosen] = useState<string | null>(null);
  const thisMonth = monthOf(new Date());
  const month = chosen ?? thisMonth;
  const months = useMemo(
    () =>
      [
        ...new Set([
          thisMonth,
          ...transactions.map((t) => monthOf(t.date)),
          ...expenses.map((expense) => expense.expense_date.slice(0, 7)),
        ]),
      ].sort((a, b) => (a < b ? 1 : -1)),
    [transactions, expenses, thisMonth]
  );
  const report = useMemo(
    () => buildRealProfit(transactions, expenses, products, variants, month),
    [transactions, expenses, products, variants, month]
  );
  const isLoss = report.profit < 0;

  const handleDownload = () => {
    try {
      const filename = exportRealProfit(report, expenses, month, shopName);
      onToast({ type: 'success', title: 'Real profit downloaded', description: filename });
    } catch (error) {
      onToast({ type: 'error', title: 'Download failed', description: errorMessage(error) });
    }
  };

  return (
    <section
      id="real-profit"
      aria-labelledby="real-profit-heading"
      className="scroll-mt-24 rounded-xl border border-[#E5E7EB] bg-[#FFFFFF]"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E7EB] p-5 sm:p-6">
        <div>
          <h2
            id="real-profit-heading"
            className="font-display text-lg font-semibold tracking-tight text-[#1C1917]"
          >
            Real Profit
          </h2>
          <p className="mt-1 text-sm text-[#57534E]">After rent, salaries and all other costs</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Month of the real profit"
            value={month}
            onChange={(e) => setChosen(e.target.value)}
            className="min-h-[40px] rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] px-3 text-sm text-[#1C1917] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D]"
          >
            {months.map((value) => (
              <option key={value} value={value}>
                {monthLabel(value)}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#15803D] px-4 text-sm font-medium text-white transition-colors hover:bg-[#166534] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D] focus-visible:ring-offset-2"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Download Excel
          </button>
        </div>
      </div>

      <dl className="px-5 py-4 text-sm tabular-nums text-[#1C1917] sm:px-6">
        {statementLines(report).map(({ label, amount, strong }) => (
          <div
            key={label}
            className={`flex justify-between gap-4 py-2 ${
              strong ? 'border-y border-[#E5E7EB] font-semibold' : 'text-[#57534E]'
            }`}
          >
            <dt>{label}</dt>
            <dd className={strong ? '' : 'text-[#1C1917]'}>{signed(amount)}</dd>
          </div>
        ))}
        <div
          className={`mt-2 flex flex-wrap items-center justify-between gap-x-4 rounded-lg border px-4 py-3 ${
            isLoss
              ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
              : 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
          }`}
        >
          <dt className="font-semibold">
            {isLoss ? 'Real loss' : 'Real profit'} in {monthLabel(month)}
          </dt>
          <dd className="font-display text-[22px] font-bold tracking-tight sm:text-[26px]">
            {formatRupees(Math.abs(report.profit))}
          </dd>
        </div>
      </dl>

      <ul className="space-y-1.5 border-t border-[#E5E7EB] px-5 py-4 text-sm text-[#57534E] sm:px-6">
        {report.unknownAmount > 0 && (
          <li className="font-medium text-[#B45309]">
            Not counted: {formatRupees(report.unknownAmount)} of items with no buying price.{' '}
            <button type="button" onClick={onOpenInventory} className="underline">
              Add buying prices
            </button>
          </li>
        )}
        <li>
          {report.expenses.length === 0
            ? `No expenses in ${monthLabel(month)} yet.`
            : `${formatRupees(report.expenseTotal)} of expenses taken off.`}{' '}
          <button
            type="button"
            onClick={onOpenExpenses}
            className="font-medium text-[#15803D] underline"
          >
            {report.expenses.length === 0 ? 'Add expenses' : 'Open expenses'}
          </button>
        </li>
        <li>
          Orders not delivered yet are counted; rider tips are not.
          {month === thisMonth && ' This month is not finished, so the figure will still change.'}
        </li>
      </ul>
    </section>
  );
}
