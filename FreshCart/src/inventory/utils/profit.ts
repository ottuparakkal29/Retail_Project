export interface ProfitAmounts {
  /** What the customer paid, without GST. */
  sales: number;
  /** What the shop paid, without GST. */
  cost: number;
  profit: number;
}

/**
 * The profit on a sale. Both prices include GST, which is not the shop's own money: what it
 * collects goes to the government, less what it paid its supplier.
 */
export function profitOn(
  amount: number,
  cost: number,
  gstRate: number | null | undefined
): ProfitAmounts {
  const withGst = 1 + (gstRate ?? 0) / 100;
  return {
    sales: amount / withGst,
    cost: cost / withGst,
    profit: (amount - cost) / withGst,
  };
}

/** Percent of the sales that is profit; null without sales. */
export const marginOf = ({ sales, profit }: ProfitAmounts) =>
  sales > 0 ? (profit / sales) * 100 : null;
