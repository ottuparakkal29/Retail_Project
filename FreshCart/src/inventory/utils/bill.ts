import { BillItem, Product, ProductVariant, Sale } from '../types/inventory';
import { billGst, round } from './gst';

export interface BillLine {
  variant: ProductVariant;
  product: Product | undefined;
  item: BillItem;
  /** Before the discount. */
  amount: number;
  discount: number;
  /** What the customer pays for the line. */
  total: number;
}

/** What a discount takes off an amount. In paise, so it rounds the same way as the database. */
export function discountOn(amount: number, discount: number, isPercent: boolean): number {
  const paise = Math.round(amount * 100);
  const value = Math.round(discount * 100);
  return (isPercent ? Math.round((paise * value) / 10000) : Math.min(value, paise)) / 100;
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
        amount,
        discount,
        total: round(amount - discount),
      },
    ];
  });
}

export interface BillTotals {
  units: number;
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
export function openBillTotals(lines: BillLine[]): BillTotals {
  const { exact, ...totals } = addUp(
    lines.map(({ item, product, discount, total }) => ({
      quantity: item.quantity,
      discount,
      total,
      rate: product?.gst_rate,
    }))
  );
  const total = Math.round(exact);
  return { ...totals, roundOff: round(total - exact), total };
}

/** What the customer paid for one item of a saved bill. */
export const saleItemTotal = (item: Sale['items'][number]) =>
  round(item.price * item.quantity - (item.discount ?? 0));

export function saleTotals(sale: Sale): BillTotals {
  const { exact: _, ...totals } = addUp(
    sale.items.map((item) => ({
      quantity: item.quantity,
      discount: item.discount ?? 0,
      total: saleItemTotal(item),
      rate: item.gst_rate,
    }))
  );
  return { ...totals, roundOff: sale.round_off ?? 0, total: sale.total_rupees };
}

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
