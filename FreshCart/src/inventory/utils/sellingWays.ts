import { round } from './gst';

interface SellingInput {
  kg: number;
  /** What the shop paid for 1 kg, GST included. */
  costPerKg: number;
  /** The GST rate of the loose goods, in percent. */
  costRate: number;
  /** What one pack holds, or null when it is sold loose. */
  packKg: number | null;
  /** Of one pack, or of 1 kg when sold loose. GST included. */
  price: number;
  /** The GST rate of what is sold, in percent. */
  rate: number;
  /** The pouch and work for one pack. */
  packing: number;
}

export interface Selling {
  /** Whole packs; the kg when sold loose. */
  packs: number;
  /** Too little for another pack. It is counted as a cost, because it was paid for. */
  leftKg: number;
  /** What customers pay for all of it, GST included. */
  sales: number;
  /** What the shop paid for the goods, GST included. */
  goods: number;
  packing: number;
  /** For the government: the GST in the sales, less the GST that was paid on the goods. */
  gst: number;
  profit: number;
  /** The lowest price of one that loses nothing, GST included. */
  noLossPrice: number;
}

const gstIn = (amount: number, rate: number) => (amount * rate) / (100 + rate);

/** What is left when loose goods are sold as they are, or in packs of one size. */
export function sellingOf(input: SellingInput): Selling {
  const { kg, costPerKg, costRate, packKg, price, rate, packing } = input;
  // A small part is added, as 0.3 / 0.1 is a bit less than 3.
  const packs = packKg ? Math.floor(kg / packKg + 1e-9) : kg;
  const sales = round(packs * price);
  const goods = round(kg * costPerKg);
  const packingAll = packKg ? round(packs * packing) : 0;
  const gst = round(gstIn(sales, rate) - gstIn(goods, costRate));
  const needed = goods - gstIn(goods, costRate) + packingAll;
  return {
    packs,
    leftKg: packKg ? Math.max(Number((kg - packs * packKg).toFixed(3)), 0) : 0,
    sales,
    goods,
    packing: packingAll,
    gst,
    profit: round(sales - goods - packingAll - gst),
    noLossPrice: packs > 0 ? Math.ceil((needed / packs) * (100 + rate) - 1e-6) / 100 : 0,
  };
}
