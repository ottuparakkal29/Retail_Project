import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ChartMetric, PeriodInterval, SalesPoint, TopSellingSeries } from './types';
import { formatCompactINR, formatCompactUnits, formatINR, formatNumberIN } from './formatters';

interface TopSellingLineChartProps {
  interval: PeriodInterval;
  periodLabel: string;
  salesHistory: SalesPoint[];
  series: TopSellingSeries[];
}

interface CustomTooltipPayloadItem {
  dataKey?: string | number;
  payload?: Record<string, string | number>;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  series: TopSellingSeries[];
  visibleIds: Set<string>;
  metric: ChartMetric;
}

function ChartTooltipContent({ active, payload, series, visibleIds, metric }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  const row = payload[0]?.payload;
  if (!row) return null;

  const fullLabel = String(row.fullLabel ?? row.label ?? '');
  const visibleSeries = series.filter((s) => visibleIds.has(s.product.id));

  return (
    <div className="min-w-[260px] rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] p-3.5 shadow-[0_8px_24px_rgba(28,25,23,0.08)]">
      <div className="border-b border-[#F3F4F6] pb-2 text-xs font-semibold text-[#1C1917]">
        {fullLabel}
      </div>
      <div className="mt-2.5 space-y-2">
        {visibleSeries.map((s) => {
          const rev = Number(row[`${s.product.id}_revenue`] ?? 0);
          const units = Number(row[`${s.product.id}_units`] ?? 0);
          return (
            <div key={s.product.id} className="flex items-center justify-between gap-4 text-xs">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: s.product.color }}
                  aria-hidden="true"
                />
                <span className="truncate font-medium text-[#44403C]">{s.product.name}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0 tabular-nums">
                <span
                  className={`font-semibold ${
                    metric === 'revenue' ? 'text-[#1C1917]' : 'text-[#57534E]'
                  }`}
                >
                  {formatINR(rev)}
                </span>
                <span className="text-[#A8A29E]" aria-hidden="true">
                  ·
                </span>
                <span
                  className={`${
                    metric === 'units' ? 'font-semibold text-[#1C1917]' : 'text-[#78716C]'
                  }`}
                >
                  {formatNumberIN(units)} u
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function TopSellingLineChart({
  interval,
  periodLabel,
  salesHistory,
  series,
}: TopSellingLineChartProps) {
  const [metric, setMetric] = useState<ChartMetric>('revenue');
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(() => new Set());
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const visibleIds = useMemo(() => {
    const set = new Set<string>();
    for (const s of series) {
      if (!hiddenIds.has(s.product.id)) {
        set.add(s.product.id);
      }
    }
    return set;
  }, [series, hiddenIds]);

  const chartData = useMemo(() => {
    return salesHistory.map((point) => {
      const flat: Record<string, string | number> = {
        label: point.label,
        fullLabel: point.fullLabel,
      };
      for (const s of series) {
        const metrics = point.products[s.product.id];
        flat[`${s.product.id}_revenue`] = metrics?.revenue ?? 0;
        flat[`${s.product.id}_units`] = metrics?.units ?? 0;
      }
      return flat;
    });
  }, [salesHistory, series]);

  const toggleProduct = (productId: string) => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) {
        next.delete(productId);
      } else {
        // Keep at least one product visible so the chart never renders blank unexpectedly
        if (visibleIds.size <= 1) return prev;
        next.add(productId);
      }
      return next;
    });
  };

  const intervalSubtitle =
    interval === 'daily'
      ? 'Daily performance'
      : interval === 'monthly'
        ? 'Monthly performance'
        : 'Annual trajectory';

  return (
    <section
      id="product-trends"
      aria-labelledby="chart-heading"
      className="scroll-mt-24 rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] p-5 sm:p-6"
    >
      {/* Chart Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2
            id="chart-heading"
            className="font-display text-lg font-semibold tracking-tight text-[#1C1917]"
          >
            Top-Selling Items
          </h2>
          <p className="mt-1 text-sm text-[#57534E]">
            {intervalSubtitle}
            {series.length > 1 && ` across top ${series.length} items`}{' '}
            <span aria-hidden="true">·</span> {periodLabel}
          </p>
        </div>

        {/* Metric Switcher */}
        <div
          role="group"
          aria-label="Chart metric"
          className="inline-flex self-start rounded-lg bg-[#F5F5F4] p-1"
        >
          <button
            type="button"
            onClick={() => setMetric('revenue')}
            className={`min-h-[34px] rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D] ${
              metric === 'revenue'
                ? 'bg-[#FFFFFF] text-[#15803D] shadow-[0_1px_2px_rgba(28,25,23,0.06)]'
                : 'text-[#57534E] hover:text-[#1C1917]'
            }`}
          >
            Revenue (₹)
          </button>
          <button
            type="button"
            onClick={() => setMetric('units')}
            className={`min-h-[34px] rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D] ${
              metric === 'units'
                ? 'bg-[#FFFFFF] text-[#15803D] shadow-[0_1px_2px_rgba(28,25,23,0.06)]'
                : 'text-[#57534E] hover:text-[#1C1917]'
            }`}
          >
            Units Sold
          </button>
        </div>
      </div>

      {/* Interactive Product Legend Buttons */}
      <div className="mt-5 flex flex-wrap items-center gap-2 border-b border-[#F3F4F6] pb-4">
        {series.length === 0 && (
          <p className="text-sm text-[#57534E]">Nothing was sold in this period.</p>
        )}
        {series.map((s) => {
          const isVisible = visibleIds.has(s.product.id);
          const isHovered = hoveredId === s.product.id;
          return (
            <button
              key={s.product.id}
              type="button"
              onClick={() => toggleProduct(s.product.id)}
              onMouseEnter={() => isVisible && setHoveredId(s.product.id)}
              onMouseLeave={() => setHoveredId(null)}
              aria-pressed={isVisible}
              className={`inline-flex min-h-[36px] items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D] ${
                isVisible
                  ? isHovered
                    ? 'border-[#D6D3D1] bg-[#FAFAF9] text-[#1C1917]'
                    : 'border-[#E5E7EB] bg-[#FFFFFF] text-[#1C1917] hover:border-[#D6D3D1]'
                  : 'border-dashed border-[#E5E7EB] bg-[#FAFAF9] text-[#A8A29E]'
              }`}
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full transition-opacity"
                style={{
                  backgroundColor: s.product.color,
                  opacity: isVisible ? 1 : 0.3,
                }}
                aria-hidden="true"
              />
              <span className={isVisible ? '' : 'line-through'}>{s.product.name}</span>
              <span className="tabular-nums text-[#78716C]">
                {metric === 'revenue'
                  ? formatCompactINR(s.totalRevenue)
                  : `${formatCompactUnits(s.totalUnits)} u`}
              </span>
            </button>
          );
        })}
      </div>

      {/* Multi-line Chart */}
      <div className="mt-5 h-[330px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 10, right: 16, left: 4, bottom: 4 }}>
            <CartesianGrid vertical={false} stroke="#F1F5F4" strokeDasharray="3 3" />
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              tick={{ fill: '#78716C', fontSize: 12 }}
              dy={8}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              width={56}
              allowDecimals={metric === 'revenue'}
              tick={{ fill: '#78716C', fontSize: 12 }}
              tickFormatter={(value: number) =>
                metric === 'revenue' ? formatCompactINR(value) : formatCompactUnits(value)
              }
            />
            <Tooltip
              cursor={{ stroke: '#D6D3D1', strokeWidth: 1, strokeDasharray: '4 4' }}
              content={
                <ChartTooltipContent series={series} visibleIds={visibleIds} metric={metric} />
              }
            />
            {series.map((s) => {
              if (!visibleIds.has(s.product.id)) return null;
              const isDimmed = hoveredId !== null && hoveredId !== s.product.id;
              const isSpotlit = hoveredId === s.product.id;
              return (
                <Line
                  key={`${s.product.id}-${metric}`}
                  type="monotone"
                  dataKey={`${s.product.id}_${metric}`}
                  name={s.product.name}
                  stroke={s.product.color}
                  strokeWidth={isSpotlit ? 3 : 2.2}
                  strokeOpacity={isDimmed ? 0.22 : 1}
                  dot={interval === 'yearly' ? { r: 4, strokeWidth: 2, fill: '#FFFFFF' } : false}
                  activeDot={{ r: 5, strokeWidth: 2, stroke: '#FFFFFF', fill: s.product.color }}
                  isAnimationActive={true}
                  animationDuration={320}
                />
              );
            })}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
