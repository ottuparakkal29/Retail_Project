const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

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

/** The GST in a bill, one line per rate. `missing` counts items without a rate. */
export function billGst(items: { amount: number; rate: number | null | undefined }[]) {
  const amounts = new Map<number, number>();
  let missing = 0;
  for (const { amount, rate } of items) {
    if (rate === null || rate === undefined) missing++;
    else amounts.set(rate, (amounts.get(rate) ?? 0) + amount);
  }
  const lines = [...amounts]
    .sort(([a], [b]) => a - b)
    .map(([gstRate, price]) => calculateItemGst({ price, gstRate }));
  return { lines, missing, total: round(lines.reduce((sum, line) => sum + line.gst, 0)) };
}
