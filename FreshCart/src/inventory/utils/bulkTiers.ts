import type { BulkTier, ProductVariant } from '../types/inventory';
import { formatRupees } from './format';
import { round } from './gst';

export const MAX_TIERS = 5;

/** A bulk price as typed: in cartons, when the item has a carton. */
export interface TierDraft {
  /** From how many. */
  from: string;
  /** For one of them, GST included. */
  price: string;
}

/** What bulk buyers count in: a carton of these many, or the item itself. */
export interface TierUnit {
  size: number;
  name: 'carton' | 'sack' | 'kg' | 'pack';
}

export const tierUnit = (
  variant: Pick<ProductVariant, 'carton_quantity' | 'pack_quantity' | 'is_loose'>
): TierUnit => {
  if (variant.carton_quantity)
    return { size: variant.carton_quantity, name: variant.is_loose ? 'sack' : 'carton' };
  return { size: 1, name: variant.is_loose ? 'kg' : variant.pack_quantity > 1 ? 'carton' : 'pack' };
};

export const tierDrafts = (tiers: BulkTier[] | null | undefined, { size }: TierUnit): TierDraft[] =>
  (tiers ?? []).map((tier) => ({
    from: String(Number((tier.min_qty / size).toFixed(3))),
    price: String(round(tier.unit_price * size)),
  }));

/** As they are saved: for one item, so another carton size does not change what is paid. */
export const savedTiers = (drafts: TierDraft[], { size }: TierUnit): BulkTier[] =>
  drafts
    .map(({ from, price }) => ({
      min_qty: Math.round(Number(from) * size),
      unit_price: Number((Number(price) / size).toFixed(6)),
    }))
    .sort((a, b) => a.min_qty - b.min_qty);

/** What is wrong, or an empty text. `usual` is the price of one item, GST included. */
export function tierProblem(drafts: TierDraft[], unit: TierUnit, usual: number): string {
  if (drafts.some(({ from, price }) => !(Number(from) > 0 && Number(price) > 0)))
    return 'Enter the quantity and the price of every bulk price, or remove it.';
  const tiers = savedTiers(drafts, unit);
  if (tiers.some(({ min_qty }) => min_qty < 2)) return `A bulk price starts from 2 ${unit.name}s.`;
  if (tiers.some(({ min_qty }) => min_qty > 1000000)) return 'That bulk quantity is too big.';
  const isOutOfStep = tiers.some(
    ({ min_qty, unit_price }, index) =>
      (index > 0 && min_qty === tiers[index - 1].min_qty) ||
      unit_price >= (index > 0 ? tiers[index - 1].unit_price : usual)
  );
  return isOutOfStep
    ? `A bigger quantity needs a lower price. Your usual price is ${formatRupees(round(usual * unit.size))} a ${unit.name}.`
    : '';
}
