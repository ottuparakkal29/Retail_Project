import type { Product, ProductVariant } from '../types/inventory';
import type {
  PeriodInterval,
  SalesAnalytics,
  SalesPoint,
  Transaction,
  TransactionFilter,
  TransactionGroup,
} from './types';

const LINE_COLORS = ['#15803D', '#0D9488', '#2563EB', '#D97706'];

const PERIODS: Record<PeriodInterval, { count: number; unit: string }> = {
  daily: { count: 14, unit: 'days' },
  monthly: { count: 12, unit: 'months' },
  yearly: { count: 4, unit: 'years' },
};

const format = (date: Date, options: Intl.DateTimeFormatOptions) =>
  date.toLocaleDateString('en-IN', options);

export const formatDate = (date: Date) =>
  format(date, { day: '2-digit', month: 'short', year: 'numeric' });

export const formatTime = (date: Date) =>
  date
    .toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })
    .toUpperCase();

/** The start of the day, month or year that is `back` before the date's own. */
function periodStart(date: Date, interval: PeriodInterval, back = 0): Date {
  const [year, month, day] = [date.getFullYear(), date.getMonth(), date.getDate()];
  if (interval === 'daily') return new Date(year, month, day - back);
  if (interval === 'monthly') return new Date(year, month - back, 1);
  return new Date(year - back, 0, 1);
}

/** The same moment, `back` days, months or years earlier. */
function shiftBack(date: Date, interval: PeriodInterval, back: number): Date {
  const shifted = new Date(date);
  if (interval === 'daily') {
    shifted.setDate(date.getDate() - back);
    return shifted;
  }
  shifted.setMonth(date.getMonth() - (interval === 'monthly' ? back : back * 12));
  // 31 March minus one month would roll over into March again.
  if (shifted.getDate() !== date.getDate()) shifted.setDate(0);
  return shifted;
}

const periodKey = (date: Date, interval: PeriodInterval) =>
  String(periodStart(date, interval).getTime());

function pointLabels(start: Date, interval: PeriodInterval) {
  if (interval === 'daily') {
    return {
      label: format(start, { day: 'numeric', month: 'short' }),
      fullLabel: format(start, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }),
    };
  }
  if (interval === 'monthly') {
    return {
      label: format(start, { month: 'short' }),
      fullLabel: format(start, { month: 'long', year: 'numeric' }),
    };
  }
  const year = String(start.getFullYear());
  return { label: year, fullLabel: year };
}

function periodRange(first: Date, now: Date, interval: PeriodInterval): string {
  if (interval === 'yearly') return `${first.getFullYear()}–${now.getFullYear()}`;
  if (interval === 'daily') return `${formatDate(first)} – ${formatDate(now)}`;
  const month = (date: Date) => format(date, { month: 'short', year: 'numeric' });
  return `${month(first)} – ${month(now)}`;
}

interface Totals {
  revenue: number;
  orders: number;
  products: Map<string, { name: string; revenue: number; units: number }>;
}

/** A refund counts against the sales of its own day. */
export const signOf = (transaction: Transaction) => (transaction.channel === 'Refund' ? -1 : 1);

/** Cancelled orders are not sales, so they are left out. */
function addUp(transactions: Transaction[]): Totals {
  const totals: Totals = { revenue: 0, orders: 0, products: new Map() };
  for (const transaction of transactions) {
    if (transaction.status === 'Cancelled') continue;
    const sign = signOf(transaction);
    totals.revenue += sign * transaction.totalAmount;
    if (sign > 0) totals.orders += 1;
    for (const item of transaction.items) {
      const name = `${item.name} ${item.packSize}`.trim();
      // Newest first, so a renamed product keeps its latest name.
      const product = totals.products.get(item.productKey) ?? { name, revenue: 0, units: 0 };
      product.revenue += sign * item.lineTotal;
      product.units += sign * item.quantity;
      totals.products.set(item.productKey, product);
    }
  }
  return totals;
}

const growth = (current: number, previous: number) =>
  previous > 0 ? ((current - previous) / previous) * 100 : null;

const percentOf = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

/** Sales for the last 14 days, 12 months or 4 years. Transactions must be newest first. */
export function buildAnalytics(
  all: Transaction[],
  interval: PeriodInterval,
  products: Product[],
  variants: ProductVariant[],
  now: Date
): SalesAnalytics {
  const { count, unit } = PERIODS[interval];
  const first = periodStart(now, interval, count - 1);
  const transactions = all.filter((t) => t.date >= first);
  const current = addUp(transactions);
  // Stops at the same point in time, so a half-finished month is not compared with a full one.
  const previousStart = periodStart(first, interval, count);
  const previousEnd = shiftBack(now, interval, count);
  const previous = addUp(all.filter((t) => t.date >= previousStart && t.date <= previousEnd));

  const topSelling = [...current.products]
    // Everything sold was returned.
    .filter(([, sold]) => sold.units > 0)
    .sort(([, a], [, b]) => b.revenue - a.revenue)
    .slice(0, LINE_COLORS.length)
    .map(([id, sold], index) => {
      const variant = variants.find((v) => v.id === id);
      const product = products.find((p) => p.id === variant?.product_id);
      return {
        product: {
          id,
          name: sold.name,
          sku: variant?.sku ?? '',
          category: product?.category ?? '',
          color: LINE_COLORS[index],
        },
        totalRevenue: sold.revenue,
        totalUnits: sold.units,
        growthPercent: growth(sold.revenue, previous.products.get(id)?.revenue ?? 0),
      };
    });

  const byPeriod = groupByPeriod(transactions, interval);
  const salesHistory: SalesPoint[] = Array.from({ length: count }, (_, index) => {
    const start = periodStart(now, interval, count - 1 - index);
    const key = periodKey(start, interval);
    const totals = addUp(byPeriod.get(key) ?? []);
    return {
      key,
      ...pointLabels(start, interval),
      totalRevenue: totals.revenue,
      totalOrders: totals.orders,
      totalUnits: [...totals.products.values()].reduce((sum, p) => sum + p.units, 0),
      products: Object.fromEntries(totals.products),
    };
  });

  const onlineSettlements = transactions
    .filter((t) => t.paymentMethod === 'UPI / Online' && t.isPaid && t.status !== 'Cancelled')
    .reduce((sum, t) => sum + signOf(t) * (t.totalAmount - (t.credit ?? 0)), 0);
  const sales = transactions.filter((t) => signOf(t) > 0);

  return {
    interval,
    periodLabel: `Last ${count} ${unit} (${periodRange(first, now, interval)})`,
    metrics: {
      totalRevenue: current.revenue,
      revenueTrendPercent: growth(current.revenue, previous.revenue),
      totalOrders: current.orders,
      ordersTrendPercent: growth(current.orders, previous.orders),
      averageOrderValue: current.orders > 0 ? current.revenue / current.orders : 0,
      onlineSettlements,
      onlineSharePercent: percentOf(onlineSettlements, current.revenue),
      completionRate: percentOf(sales.filter((t) => t.status === 'Completed').length, sales.length),
      comparisonLabel: `vs previous ${count} ${unit}`,
    },
    salesHistory,
    topSelling,
    transactions,
  };
}

/** For example "Cash + Pay Later" when only a part was paid at once. */
export const paymentLabel = ({ paymentMethod, credit }: Transaction) =>
  credit && paymentMethod !== 'Pay Later' ? `${paymentMethod} + Pay Later` : paymentMethod;

export function itemsSummary({ items }: Transaction): string {
  const [item] = items;
  if (!item) return 'No items';
  const pack = item.packSize ? ` (${item.packSize})` : '';
  const others = items.length - 1;
  const more = others > 0 ? ` + ${others} ${others === 1 ? 'item' : 'items'}` : '';
  return `${item.name}${pack} × ${item.quantity}${more}`;
}

function matches(transaction: Transaction, filter: TransactionFilter, query: string): boolean {
  if (filter === 'Online' && transaction.paymentMethod !== 'UPI / Online') return false;
  if (filter === 'Cash' && !['COD', 'Cash'].includes(transaction.paymentMethod)) return false;
  if (filter === 'Completed' && transaction.status !== 'Completed') return false;
  return [
    transaction.customerName,
    transaction.customerPhone ?? '',
    transaction.reference,
    transaction.channel,
    paymentLabel(transaction),
    ...transaction.items.map((item) => `${item.name} ${item.packSize}`),
  ]
    .join(' ')
    .toLowerCase()
    .includes(query);
}

function groupLabel(date: Date, interval: PeriodInterval, now: Date): string {
  if (interval !== 'daily') return pointLabels(date, interval).fullLabel;
  const key = periodKey(date, 'daily');
  if (key === periodKey(now, 'daily')) return `Today · ${formatDate(date)}`;
  if (key === String(periodStart(now, 'daily', 1).getTime()))
    return `Yesterday · ${formatDate(date)}`;
  return formatDate(date);
}

/** The matching transactions by day, month or year, newest first. */
export function groupTransactions(
  transactions: Transaction[],
  interval: PeriodInterval,
  filter: TransactionFilter,
  search: string,
  now: Date
): TransactionGroup[] {
  const query = search.trim().toLowerCase();
  const found = transactions.filter((t) => matches(t, filter, query));
  return [...groupByPeriod(found, interval)].map(([key, group]) => ({
    key,
    label: groupLabel(group[0].date, interval, now),
    totalAmount: addUp(group).revenue,
    transactions: group,
  }));
}

function groupByPeriod(transactions: Transaction[], interval: PeriodInterval) {
  const groups = new Map<string, Transaction[]>();
  for (const transaction of transactions) {
    const key = periodKey(transaction.date, interval);
    const group = groups.get(key);
    if (group) group.push(transaction);
    else groups.set(key, [transaction]);
  }
  return groups;
}
