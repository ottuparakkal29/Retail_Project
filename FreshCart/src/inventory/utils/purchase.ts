export interface PurchaseAmounts {
  /** What the shop pays for the line, GST included. */
  total: number;
  /** The GST inside the total. */
  gst: number;
  /** The buying price of one, GST included. */
  cost: number;
}

/** One line of a supplier's bill. In paise, so it rounds the same way as save_purchase. */
export function purchaseAmounts(
  price: number,
  quantity: number,
  gstRate: number | null | undefined,
  pricesWithGst: boolean
): PurchaseAmounts {
  const rate = gstRate ?? 0;
  const amount = Math.round(price * 100) * quantity;
  const total = pricesWithGst ? amount : Math.round((amount * (100 + rate)) / 100);
  const gst = pricesWithGst ? Math.round((total * rate) / (100 + rate)) : total - amount;
  return {
    total: total / 100,
    gst: gst / 100,
    cost: Math.max(Math.round(total / quantity), 1) / 100,
  };
}
