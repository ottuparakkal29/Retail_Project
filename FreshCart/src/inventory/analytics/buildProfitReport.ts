import type { Product, ProductVariant } from '../types/inventory';
import { spreadDiscount } from '../utils/gst';
import { ProfitAmounts, profitOn } from '../utils/profit';
import { signOf } from './analytics';
import type { Transaction } from './types';

export interface ProductProfit extends ProfitAmounts {
  key: string;
  name: string;
  units: number;
}

export interface ProfitReportData extends ProfitAmounts {
  /** Most profit first. */
  products: ProductProfit[];
  /** What customers paid for items without a buying price. They are in no other figure. */
  unknownAmount: number;
  /** Some items were sold before their buying price was added, so today's was used. */
  isEstimated: boolean;
}

/** The profit on the items of these sales. Cancelled orders are left out, as in the revenue. */
export function buildProfitReport(
  transactions: Transaction[],
  products: Product[],
  variants: ProductVariant[]
): ProfitReportData {
  const packs = new Map(variants.map((variant) => [variant.id, variant]));
  const rates = new Map(products.map((product) => [product.id, product.gst_rate]));
  const byProduct = new Map<string, ProductProfit>();
  const report = { sales: 0, cost: 0, profit: 0, unknownAmount: 0, isEstimated: false };

  for (const transaction of transactions) {
    if (transaction.status === 'Cancelled') continue;
    const sign = signOf(transaction);
    const items = spreadDiscount(
      transaction.items.map((item) => ({ ...item, amount: item.lineTotal, rate: item.gstRate })),
      transaction.discount
    );
    for (const item of items) {
      const pack = packs.get(item.productKey);
      const cost = item.cost ?? pack?.cost_rupees;
      if (!cost) {
        report.unknownAmount += sign * item.amount;
        continue;
      }
      if (!item.cost) report.isEstimated = true;
      const rate = item.rate ?? (pack && rates.get(pack.product_id));
      const earned = profitOn(
        sign * item.amount,
        item.isLost ? 0 : sign * cost * item.quantity,
        rate
      );
      // Newest first, so a renamed product keeps its latest name.
      const row = byProduct.get(item.productKey) ?? {
        key: item.productKey,
        name: `${item.name} ${item.packSize}`.trim(),
        units: 0,
        sales: 0,
        cost: 0,
        profit: 0,
      };
      row.units += sign * item.quantity;
      for (const total of [row, report]) {
        total.sales += earned.sales;
        total.cost += earned.cost;
        total.profit += earned.profit;
      }
      byProduct.set(item.productKey, row);
    }
  }
  return { ...report, products: [...byProduct.values()].sort((a, b) => b.profit - a.profit) };
}
