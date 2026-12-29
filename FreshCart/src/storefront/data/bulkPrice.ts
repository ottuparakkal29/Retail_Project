import { WeightVariant } from '../types/store';

const paise = (amount: number) => Math.round(amount * 100) / 100;

/** The price of one pack, or kg, when this many are bought. Must match bulk_price in the database. */
function unitPrice(variant: WeightVariant, units: number): number {
  return Math.min(
    variant.basePrice,
    ...variant.tiers.filter(({ min_qty }) => min_qty <= units).map((tier) => tier.unit_price)
  );
}

/** What this many lots cost together, with the bulk price. Rounded the way place_order does. */
export function lineTotal(variant: WeightVariant, lots: number): number {
  const units = lots * variant.lotSize;
  // Whole numbers, as 20.833333 has no exact value here.
  return Math.round((Math.round(unitPrice(variant, units) * 1e6) * units) / 1e4) / 100;
}

/** How much less this many lots cost than at the usual price. */
export const lineSaving = (variant: WeightVariant, lots: number) =>
  paise(variant.price * lots - lineTotal(variant, lots));

/** The bulk prices of an item in lots, from the smallest quantity. */
export const bulkOffers = (variant: WeightVariant): { lots: number; price: number }[] =>
  variant.tiers
    .filter((tier) => tier.unit_price < variant.basePrice)
    .map((tier) => ({
      lots: Math.ceil(tier.min_qty / variant.lotSize),
      price: paise(tier.unit_price * variant.lotSize),
    }))
    .sort((a, b) => a.lots - b.lots);
