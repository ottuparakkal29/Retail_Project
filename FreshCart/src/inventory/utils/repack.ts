import type { HsnCode, Product, ProductVariant } from '../types/inventory';
import { round } from './gst';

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

/** The HSN code for loose goods once they are packed, or null when it has to be chosen. */
export function packedCode(code: string | null, hsnCodes: HsnCode[]): string | null {
  const isLooseCode = hsnCodes.some(
    (item) => item.hsn_code === code && /\bloose\b/i.test(item.description)
  );
  if (!code || !isLooseCode) return code;
  // The longer code under a loose one is for the same goods in packs. Left empty when there is
  // none, so that nobody keeps the 0% of loose goods by mistake.
  const packed = hsnCodes.find(
    (item) => item.hsn_code.startsWith(code) && /\bpre-packed\b/i.test(item.description)
  );
  return packed?.hsn_code ?? null;
}

/** A price that customers pay, as the shop saves it: before GST when GST is added on top. */
export const priceToSave = ({ is_tax_inclusive, gst_rate }: Product, price: number) =>
  is_tax_inclusive ? price : round((price * 100) / (100 + (gst_rate ?? 0)));

/** The day some days after one like 2026-12-29. */
export function addDays(date: string, days: number): string {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

/** The same day some months later, or the last day of a shorter month. */
export function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay)))
    .toISOString()
    .slice(0, 10);
}

/** For example 29/12/2026, as on a sticker. */
export const shortDate = (date: string) => date.split('-').reverse().join('/');

/** For example "500 g", or an empty text for something sold by the piece. */
export const netWeight = ({ weight_value, weight_unit, pack_quantity }: ProductVariant) =>
  weight_unit === 'unit'
    ? ''
    : `${pack_quantity > 1 ? `${pack_quantity} × ` : ''}${weight_value} ${weight_unit}`;
