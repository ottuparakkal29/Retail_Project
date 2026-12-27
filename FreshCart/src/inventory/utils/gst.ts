export const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

interface ItemGstInput {
  /** Per unit, in rupees. */
  price: number;
  quantity?: number;
  /** Percent. */
  gstRate: number;
  /** False when the GST is added on top of the price. */
  isTaxInclusive?: boolean;
  /** Sold to another state: IGST instead of CGST and SGST. */
  isInterState?: boolean;
}

export interface ItemGst {
  rate: number;
  /** What the customer pays for one. */
  unitPrice: number;
  /** The amount without GST. */
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  gst: number;
  /** What the customer pays for all. */
  total: number;
}

/** Splits an item's amount into its price and GST. CGST and SGST are always equal halves. */
export function calculateItemGst({
  price,
  quantity = 1,
  gstRate,
  isTaxInclusive = true,
  isInterState = false,
}: ItemGstInput): ItemGst {
  // In paise, so it rounds the same way as the database.
  const unitPrice = isTaxInclusive
    ? price
    : Math.round((Math.round(price * 100) * (100 + gstRate)) / 100) / 100;
  const total = round(unitPrice * quantity);
  const inside = (total * gstRate) / (100 + gstRate);
  const half = isInterState ? 0 : round(inside / 2);
  const igst = isInterState ? round(inside) : 0;
  const gst = round(half * 2 + igst);
  return {
    rate: gstRate,
    unitPrice,
    taxable: round(total - gst),
    cgst: half,
    sgst: half,
    igst,
    gst,
    total,
  };
}

export interface GstItem {
  amount: number;
  rate: number | null | undefined;
}

/** Splits a total in proportion to the amounts. The shares always add up to the total. */
export function shareOut(total: number, amounts: number[]): number[] {
  let totalLeft = total;
  let amountLeft = amounts.reduce((sum, amount) => sum + amount, 0);
  return amounts.map((amount) => {
    const share = amountLeft > 0 ? round((totalLeft * amount) / amountLeft) : 0;
    totalLeft -= share;
    amountLeft -= amount;
    return share;
  });
}

/** Takes a bill's discount off its items in proportion, as GST is due on what is really paid. */
export function spreadDiscount<T extends GstItem>(items: T[], discount: number): T[] {
  const shares = shareOut(
    discount,
    items.map((item) => item.amount)
  );
  return items.map((item, index) => ({ ...item, amount: item.amount - shares[index] }));
}

/** The GST in a bill, one line per rate. `missing` counts items without a rate. */
export function billGst(items: GstItem[], discount = 0) {
  const amounts = new Map<number, number>();
  let missing = 0;
  for (const { amount, rate } of spreadDiscount(items, discount)) {
    if (rate === null || rate === undefined) missing++;
    else amounts.set(rate, (amounts.get(rate) ?? 0) + amount);
  }
  const lines = [...amounts]
    .sort(([a], [b]) => a - b)
    .map(([gstRate, price]) => calculateItemGst({ price, gstRate }));
  return { lines, missing, total: round(lines.reduce((sum, line) => sum + line.gst, 0)) };
}
