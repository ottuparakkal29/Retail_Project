import { Sale } from '../types/inventory';
import { saleItemTotal } from './bill';
import { round } from './gst';

export interface RefundLine {
  item: Sale['items'][number];
  returned: number;
  /** What can still be returned. */
  left: number;
}

export const refundLines = ({ items, refunds = [] }: Sale): RefundLine[] =>
  items.map((item) => {
    const returned = refunds
      .flatMap((refund) => refund.items)
      .filter((back) => back.variant_id === item.variant_id)
      .reduce((sum, back) => sum + back.quantity, 0);
    return { item, returned, left: item.quantity - returned };
  });

export const refundedAmount = ({ refunds = [] }: Sale) =>
  round(refunds.reduce((sum, refund) => sum + refund.amount_rupees, 0));

export const canRefund = (sale: Sale) => refundLines(sale).some(({ left }) => left > 0);

/**
 * What the customer gets back for these quantities by variant id. In paise, so it rounds the same
 * way as refund_sale in the database.
 */
export function refundAmount(sale: Sale, quantities: Record<string, number>): number {
  const lines = refundLines(sale);
  const left = Math.round((sale.total_rupees - refundedAmount(sale)) * 100);
  if (lines.every(({ item, left: units }) => (quantities[item.variant_id] ?? 0) === units))
    return left / 100;
  const paise = lines.reduce((sum, { item, returned }) => {
    const paid = Math.round(saleItemTotal(item) * 100);
    const upTo = (units: number) => Math.round((paid * units) / item.quantity);
    return sum + upTo(returned + (quantities[item.variant_id] ?? 0)) - upTo(returned);
  }, 0);
  return Math.min(Math.round(paise / 100) * 100, left) / 100;
}

/** The part of a refund that comes off what the customer owes, as refund_sale works it out. */
export function creditOff(sale: Sale, amount: number, owed: number): number {
  const taken = (sale.refunds ?? []).reduce((sum, refund) => sum + (refund.credit_rupees ?? 0), 0);
  return Math.max(0, Math.min(amount, round((sale.credit_rupees ?? 0) - taken), owed));
}
