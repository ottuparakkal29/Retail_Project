import React, { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';

import type { DayBookRow } from '../../staffApi';
import { formatDate, formatTime } from '../../analytics/analytics';
import { monthLabel } from '../../utils/expense';
import { formatRupees } from '../../utils/format';
import { PAYMENT_LABELS } from '../../utils/payroll';

const FILTERS = [
  { id: 'all', label: 'All Entries' },
  { id: 'salary', label: 'Staff Salary' },
  { id: 'income', label: 'Income' },
  { id: 'expense', label: 'Expenses' },
] as const;

/** Saved for a day, not for a time. */
const isMidnight = (date: Date) => date.getHours() === 0 && date.getMinutes() === 0;

/** The money that came in and went out in a month. */
export const DayBook: React.FC<{ rows: DayBookRow[] | null; month: string }> = ({
  rows,
  month,
}) => {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const shown = (rows ?? []).filter(({ category, is_income }) => {
    if (filter === 'salary') return category === 'Staff Salary';
    return filter === 'all' || is_income === (filter === 'income');
  });

  return (
    <section
      aria-label="Day book"
      className="mt-5 overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white"
    >
      <div className="flex flex-col gap-3 border-b border-[#F5F5F4] px-5 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-base font-bold">Accounting Day Book</h2>
          <p className="text-xs text-[#78716C]">
            Money in and out in {monthLabel(month)}. Paid salaries are added by themselves.
          </p>
        </div>
        <div
          role="group"
          aria-label="Show"
          className="inline-flex flex-wrap items-center gap-1 self-start rounded-xl bg-[#F5F5F4] p-1"
        >
          {FILTERS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
              className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all sm:px-3 ${
                filter === id
                  ? 'bg-white text-[#1C1917] shadow-sm'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {shown.length === 0 ? (
        <p role="status" className="px-6 py-12 text-center text-sm text-[#78716C]">
          {rows ? 'No entries here for this month.' : 'Loading…'}
        </p>
      ) : (
        <table className="w-full text-left text-xs max-md:block">
          <thead className="max-md:sr-only">
            <tr className="border-b border-[#F5F5F4] bg-[#FAFAF9] text-[11px] font-semibold text-[#57534E]">
              <th className="px-6 py-3">Date &amp; Time</th>
              <th className="px-4 py-3">Description</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Mode</th>
              <th className="px-6 py-3 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F5F5F4] max-md:block">
            {shown.map((row) => {
              const date = new Date(row.happened_at);
              const Arrow = row.is_income ? ArrowDownLeft : ArrowUpRight;
              return (
                <tr
                  key={row.id}
                  className="transition-colors hover:bg-[#FAFAF9]/70 max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-x-3 max-md:gap-y-0.5 max-md:px-5 max-md:py-3"
                >
                  <td className="tabular-nums text-[#57534E] max-md:order-3 md:px-6 md:py-3.5">
                    <span className="whitespace-nowrap font-medium text-[#1C1917]">
                      {formatDate(date)}
                    </span>
                    <span className="block text-[11px] text-[#78716C] max-md:ml-1.5 max-md:inline">
                      {isMidnight(date) ? '' : formatTime(date)}
                    </span>
                  </td>
                  <td className="break-words max-md:order-1 md:px-4 md:py-3.5">
                    <span className="font-semibold">{row.title}</span>
                    {row.reference && (
                      <span className="ml-2 whitespace-nowrap font-mono text-[10px] text-[#15803D]">
                        {row.reference}
                      </span>
                    )}
                  </td>
                  <td className="max-md:hidden md:px-4 md:py-3.5">
                    <span
                      className={`font-semibold ${
                        row.is_income || row.category === 'Staff Salary'
                          ? 'text-[#15803D]'
                          : 'text-[#57534E]'
                      }`}
                    >
                      {row.category}
                    </span>
                  </td>
                  <td className="font-medium text-[#57534E] max-md:order-4 max-md:text-right md:px-4 md:py-3.5">
                    {row.mode ? PAYMENT_LABELS[row.mode] : '–'}
                  </td>
                  <td
                    className={`whitespace-nowrap text-right font-mono text-sm font-bold tabular-nums max-md:order-2 md:px-6 md:py-3.5 ${
                      row.is_income ? 'text-[#15803D]' : ''
                    }`}
                  >
                    <Arrow
                      className={`mr-1 inline h-3.5 w-3.5 ${row.is_income ? '' : 'text-[#B45309]'}`}
                      aria-hidden="true"
                    />
                    {row.is_income ? '+' : '−'}
                    {formatRupees(row.amount)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
};
