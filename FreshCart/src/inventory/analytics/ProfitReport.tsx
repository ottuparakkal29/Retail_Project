import { useState } from 'react';

import { formatRupees } from '../utils/format';
import { marginOf } from '../utils/profit';
import type { ProfitReportData } from './buildProfitReport';
import { formatINR } from './formatters';

interface ProfitReportProps {
  report: ProfitReportData;
  periodLabel: string;
  onOpenInventory: () => void;
}

const SHORT_LIST = 5;
const FIRST_CELL = 'py-3 pl-5 pr-2.5 text-left sm:px-6';
const CELL = 'whitespace-nowrap px-2.5 py-3 text-right last:pr-5 sm:px-6 sm:last:pr-6';
// A phone has room for the profit, not for how it was worked out.
const WIDE_CELL = `${CELL} hidden sm:table-cell`;

const percent = (value: number | null) => (value === null ? '–' : `${value.toFixed(1)}%`);
const profitColor = (profit: number) => (profit < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]');

/** What the shop earned on its items in the period on screen. */
export function ProfitReport({ report, periodLabel, onOpenInventory }: ProfitReportProps) {
  const [showAll, setShowAll] = useState(false);
  const { products, unknownAmount } = report;
  const shown = showAll ? products : products.slice(0, SHORT_LIST);
  const losses = products.filter((product) => product.profit < 0);
  const figures = [
    {
      label: report.profit < 0 ? 'Loss' : 'Profit',
      value: formatINR(Math.abs(report.profit)),
      color: profitColor(report.profit),
    },
    { label: 'Profit Margin', value: percent(marginOf(report)), color: profitColor(report.profit) },
    { label: 'Sales before GST', value: formatINR(report.sales), color: 'text-[#1C1917]' },
    { label: 'Buying Cost before GST', value: formatINR(report.cost), color: 'text-[#1C1917]' },
  ];

  return (
    <section
      id="profit"
      aria-labelledby="profit-heading"
      className="scroll-mt-24 rounded-xl border border-[#E5E7EB] bg-[#FFFFFF]"
    >
      <div className="border-b border-[#E5E7EB] p-5 sm:p-6">
        <h2
          id="profit-heading"
          className="font-display text-lg font-semibold tracking-tight text-[#1C1917]"
        >
          Profit
        </h2>
        <p className="mt-1 text-sm text-[#57534E]">{periodLabel}</p>
      </div>

      {products.length === 0 ? (
        <div className="px-6 py-10 text-center text-sm text-[#57534E]">
          <p>
            {unknownAmount > 0
              ? 'Add what you pay for each item, and your profit shows here.'
              : 'No sales in this period.'}
          </p>
          {unknownAmount > 0 && (
            <button
              type="button"
              onClick={onOpenInventory}
              className="mt-4 min-h-[40px] rounded-lg bg-[#15803D] px-4 text-sm font-medium text-white transition-colors hover:bg-[#166534] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D] focus-visible:ring-offset-2"
            >
              Add Buying Prices
            </button>
          )}
        </div>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-5 border-b border-[#E5E7EB] p-5 sm:p-6 lg:grid-cols-4">
            {figures.map(({ label, value, color }) => (
              <div key={label}>
                <dt className="text-sm font-medium text-[#57534E]">{label}</dt>
                <dd
                  className={`mt-1.5 font-display text-[22px] font-bold leading-tight tracking-tight tabular-nums sm:text-[26px] ${color}`}
                >
                  {value}
                </dd>
              </div>
            ))}
          </dl>
          <div className="overflow-x-auto">
            <table className="w-full text-sm sm:min-w-[640px] tabular-nums text-[#1C1917]">
              <thead>
                <tr className="border-b border-[#E5E7EB] text-xs text-[#57534E]">
                  <th className={`${FIRST_CELL} font-medium`}>Item</th>
                  <th className={`${CELL} font-medium`}>Sold</th>
                  <th className={`${WIDE_CELL} font-medium`}>Sales</th>
                  <th className={`${WIDE_CELL} font-medium`}>Cost</th>
                  <th className={`${CELL} font-medium`}>Profit</th>
                  <th className={`${CELL} font-medium`}>Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {shown.map((product) => (
                  <tr key={product.key}>
                    <td className={`${FIRST_CELL} font-medium`}>{product.name}</td>
                    <td className={CELL}>{product.units}</td>
                    <td className={WIDE_CELL}>{formatRupees(product.sales)}</td>
                    <td className={WIDE_CELL}>{formatRupees(product.cost)}</td>
                    <td className={`${CELL} font-semibold ${profitColor(product.profit)}`}>
                      {product.profit < 0 && '-'}
                      {formatRupees(Math.abs(product.profit))}
                    </td>
                    <td className={CELL}>{percent(marginOf(product))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {products.length > SHORT_LIST && (
            <button
              type="button"
              aria-expanded={showAll}
              onClick={() => setShowAll(!showAll)}
              className="w-full border-t border-[#E5E7EB] py-3 text-sm font-medium text-[#15803D] transition-colors hover:bg-[#F0FDF4]"
            >
              {showAll ? 'Show fewer items' : `Show all ${products.length} items`}
            </button>
          )}
          <ul className="space-y-1.5 border-t border-[#E5E7EB] px-5 py-4 text-sm text-[#57534E] sm:px-6">
            {losses.length > 0 && (
              <li className="font-medium text-[#B91C1C]">
                Sold at a loss: {losses.map((product) => product.name).join(', ')}
              </li>
            )}
            {unknownAmount > 0 && (
              <li className="font-medium text-[#B45309]">
                Not counted: {formatRupees(unknownAmount)} of items with no buying price.{' '}
                <button type="button" onClick={onOpenInventory} className="underline">
                  Add buying prices
                </button>
              </li>
            )}
            {report.isEstimated && (
              <li>Items sold before you added their buying price use today’s buying price.</li>
            )}
            <li>
              This is the profit on your items only. Rent, salaries and other expenses are in Real
              Profit below.
            </li>
          </ul>
        </>
      )}
    </section>
  );
}
