import type { ProductVariant } from '../types/inventory';

const KG = { kg: 1, g: 0.001, lb: 0.45359237, oz: 0.028349523125 };

/** What one pack holds in kg, or null when it is not sold by weight. */
export function packKg({
  weight_value,
  weight_unit,
  pack_quantity,
}: ProductVariant): number | null {
  const unit = KG[weight_unit as keyof typeof KG];
  return unit ? weight_value * unit * pack_quantity : null;
}

/** The day some days after one like 2026-12-29. */
export function addDays(date: string, days: number): string {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

/** For example 29/12/2026, as on a sticker. */
export const shortDate = (date: string) => date.split('-').reverse().join('/');

/** For example "500 g", or an empty text for something sold by the piece. */
export const netWeight = ({ weight_value, weight_unit, pack_quantity }: ProductVariant) =>
  weight_unit === 'unit'
    ? ''
    : `${pack_quantity > 1 ? `${pack_quantity} × ` : ''}${weight_value} ${weight_unit}`;
