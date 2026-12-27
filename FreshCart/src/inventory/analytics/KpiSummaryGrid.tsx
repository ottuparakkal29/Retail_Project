import { ArrowDownRight, ArrowUpRight } from 'lucide-react';

import { formatINR, formatNumberIN, formatSignedPercent } from './formatters';
import type { AnalyticsMetrics, TopSellingSeries } from './types';

interface KpiSummaryGridProps {
  metrics: AnalyticsMetrics;
  /** Missing when nothing was sold. */
  topSeller?: TopSellingSeries;
}

export function KpiSummaryGrid({ metrics, topSeller }: KpiSummaryGridProps) {
  const { revenueTrendPercent, ordersTrendPercent } = metrics;
  const isPositiveRevenue = (revenueTrendPercent ?? 0) >= 0;
  const isPositiveOrders = (ordersTrendPercent ?? 0) >= 0;

  return (
    <section
      aria-label="Key performance summary"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      {/* 1. Total Revenue */}
      <article className="flex flex-col justify-between rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] p-5 transition-colors duration-150 hover:border-[#D6D3D1]">
        <div className="text-sm font-medium text-[#57534E]">Total Revenue</div>
        <div className="mt-3 font-display text-[26px] font-bold leading-tight tracking-tight text-[#1C1917] tabular-nums">
          {formatINR(metrics.totalRevenue)}
        </div>
        <div className="mt-2.5 flex items-center gap-1.5 text-xs text-[#57534E]">
          {revenueTrendPercent === null ? (
            <span className="truncate">No earlier sales to compare</span>
          ) : (
            <>
              <span
                className={`inline-flex items-center gap-0.5 font-semibold tabular-nums ${
                  isPositiveRevenue ? 'text-[#15803D]' : 'text-[#DC2626]'
                }`}
              >
                {isPositiveRevenue ? (
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <ArrowDownRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                {formatSignedPercent(revenueTrendPercent)}
              </span>
              <span aria-hidden="true" className="text-[#A8A29E]">
                ·
              </span>
              <span className="truncate">{metrics.comparisonLabel}</span>
            </>
          )}
        </div>
      </article>

      {/* 2. Total Orders */}
      <article className="flex flex-col justify-between rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] p-5 transition-colors duration-150 hover:border-[#D6D3D1]">
        <div className="text-sm font-medium text-[#57534E]">Total Orders</div>
        <div className="mt-3 font-display text-[26px] font-bold leading-tight tracking-tight text-[#1C1917] tabular-nums">
          {formatNumberIN(metrics.totalOrders)}
        </div>
        <div className="mt-2.5 flex items-center gap-1.5 text-xs text-[#57534E]">
          <span className="font-semibold text-[#1C1917] tabular-nums">
            Avg {formatINR(metrics.averageOrderValue)}
          </span>
          {ordersTrendPercent !== null && (
            <>
              <span aria-hidden="true" className="text-[#A8A29E]">
                ·
              </span>
              <span
                className={`inline-flex items-center gap-0.5 font-medium tabular-nums ${
                  isPositiveOrders ? 'text-[#15803D]' : 'text-[#DC2626]'
                }`}
              >
                {formatSignedPercent(ordersTrendPercent)}
              </span>
            </>
          )}
        </div>
      </article>

      {/* 3. Top-Selling Product */}
      <article className="flex flex-col justify-between rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] p-5 transition-colors duration-150 hover:border-[#D6D3D1]">
        <div className="text-sm font-medium text-[#57534E]">Top-Selling Product</div>
        <div
          className="mt-3 truncate font-display text-[20px] font-bold leading-snug tracking-tight text-[#1C1917]"
          title={topSeller?.product.name}
        >
          {topSeller?.product.name ?? 'No sales yet'}
        </div>
        <div className="mt-2.5 flex items-center gap-1.5 text-xs text-[#57534E] tabular-nums">
          <span className="font-semibold text-[#15803D]">
            {formatNumberIN(topSeller?.totalUnits ?? 0)} units sold
          </span>
          <span aria-hidden="true" className="text-[#A8A29E]">
            ·
          </span>
          <span>{formatINR(topSeller?.totalRevenue ?? 0)}</span>
        </div>
      </article>

      {/* 4. Net Settlements */}
      <article className="flex flex-col justify-between rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] p-5 transition-colors duration-150 hover:border-[#D6D3D1]">
        <div className="text-sm font-medium text-[#57534E]">Net Settlements (UPI / Card)</div>
        <div className="mt-3 font-display text-[26px] font-bold leading-tight tracking-tight text-[#1C1917] tabular-nums">
          {formatINR(metrics.digitalSettlements)}
        </div>
        <div className="mt-2.5 flex items-center gap-1.5 text-xs text-[#57534E] tabular-nums">
          <span className="font-semibold text-[#15803D]">
            {metrics.completionRate.toFixed(1)}% completion rate
          </span>
          <span aria-hidden="true" className="text-[#A8A29E]">
            ·
          </span>
          <span>{Math.round(metrics.digitalSharePercent)}% digital</span>
        </div>
      </article>
    </section>
  );
}
