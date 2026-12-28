import { BillItem, Product, ProductVariant, Sale } from '../types/inventory';
import { billGst, round } from './gst';

export interface BillLine {
  variant: ProductVariant;
  product: Product | undefined;
  item: BillItem;
  /** In rupees, on this item alone. */
  discount: number;
  /** Before the bill's discount. */
  total: number;
}

/** What a discount takes off an amount. In paise, so it rounds the same way as the database. */
export function discountOn(amount: number, discount: number, isPercent: boolean): number {
  const paise = Math.round(amount * 100);
  const value = Math.round(discount * 100);
  return (isPercent ? Math.round((paise * value) / 10000) : Math.min(value, paise)) / 100;
}

/** Each amount's share of a discount, worked out as finish_bill in the database does. */
export function discountShares(discount: number, amounts: number[]): number[] {
  const all = Math.round(discount * 100);
  const paise = amounts.map((amount) => Math.round(amount * 100));
  const sum = paise.reduce((total, amount) => total + amount, 0);
  let running = 0;
  let shared = 0;
  return paise.map((amount) => {
    running += amount;
    const upToHere = sum > 0 ? Math.round((all * running) / sum) : 0;
    const share = upToHere - shared;
    shared = upToHere;
    return share / 100;
  });
}

/** The bill's items with their products. Items deleted from the shop are left out. */
export function billLines(
  items: BillItem[],
  products: Product[],
  variants: ProductVariant[]
): BillLine[] {
  return items.flatMap((item) => {
    const variant = variants.find((v) => v.id === item.variantId);
    if (!variant) return [];
    const amount = round(variant.price_rupees * item.quantity);
    const discount = discountOn(amount, item.discount, item.discountIsPercent);
    return [
      {
        variant,
        product: products.find((p) => p.id === variant.product_id),
        item,
        discount,
        total: round(amount - discount),
      },
    ];
  });
}

export interface BillTotals {
  units: number;
  /** The items added up, before the bill's discount. */
  subtotal: number;
  /** Everything taken off, in rupees. */
  discount: number;
  /** Without GST. */
  taxable: number;
  cgst: number;
  sgst: number;
  /** Items without a GST rate. */
  missing: number;
  roundOff: number;
  /** What the customer pays. */
  total: number;
}

interface TotalsItem {
  quantity: number;
  discount: number;
  total: number;
  rate: number | null | undefined;
}

function addUp(items: TotalsItem[]) {
  const sum = (pick: (item: TotalsItem) => number) =>
    round(items.reduce((total, item) => total + pick(item), 0));
  const exact = sum((item) => item.total);
  const gst = billGst(items.map((item) => ({ amount: item.total, rate: item.rate })));
  const half = round(gst.lines.reduce((total, line) => total + line.cgst, 0));
  return {
    units: sum((item) => item.quantity),
    discount: sum((item) => item.discount),
    taxable: round(exact - gst.total),
    cgst: half,
    sgst: half,
    missing: gst.missing,
    exact,
  };
}

/** The open bill, to the nearest rupee as finish_bill in the database does. */
export function openBillTotals(
  lines: BillLine[],
  bill: { discount: number; isPercent: boolean }
): BillTotals {
  const subtotal = round(lines.reduce((sum, line) => sum + line.total, 0));
  const shares = discountShares(
    discountOn(subtotal, bill.discount, bill.isPercent),
    lines.map((line) => line.total)
  );
  const { exact, ...totals } = addUp(
    lines.map(({ item, product, discount, total }, index) => ({
      quantity: item.quantity,
      discount: round(discount + shares[index]),
      total: round(total - shares[index]),
      rate: product?.gst_rate,
    }))
  );
  const total = Math.round(exact);
  return { ...totals, subtotal, roundOff: round(total - exact), total };
}

/** What the customer paid for one item of a saved bill. */
export const saleItemTotal = (item: Sale['items'][number]) =>
  round(item.price * item.quantity - (item.discount ?? 0));

export function saleTotals(sale: Sale): BillTotals {
  const { exact, ...totals } = addUp(
    sale.items.map((item) => ({
      quantity: item.quantity,
      discount: item.discount ?? 0,
      total: saleItemTotal(item),
      rate: item.gst_rate,
    }))
  );
  return {
    ...totals,
    subtotal: round(exact + (sale.bill_discount ?? 0)),
    roundOff: sale.round_off ?? 0,
    total: sale.total_rupees,
  };
}

/** For example "Discount (10%)". The percent is empty for a discount in rupees. */
export const discountLabel = (percent: number | null | undefined) =>
  percent ? `Discount (${percent}%)` : 'Discount';

/** The number people see. Bills from before numbers were given show part of their id. */
export const billNumber = (sale: Sale) =>
  sale.bill_number ?? `BILL-${sale.id.slice(0, 8).toUpperCase()}`;

/** Always with paise, as on a bill. */
export const formatAmount = (amount: number) =>
  amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const formatRoundOff = (amount: number) =>
  `${amount < 0 ? '-' : '+'}${formatAmount(Math.abs(amount))}`;

export const formatBillTime = (iso: string | Date) =>
  new Date(iso).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
