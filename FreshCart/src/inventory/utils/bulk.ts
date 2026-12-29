import type { ProductVariant } from '../types/inventory';
import { packKg } from './repack';

const LITRES = { l: 1, ml: 0.001 };
/** In kg or litres. Something this big is sold to shops as it is. */
const BIG = 10;

/**
 * How a manufacturer's item is sold online, where only shops can buy: by the full carton or sack.
 * Empty when it is too small to be shown there. Must match bulk_step in the database.
 */
export function bulkLot(variant: ProductVariant): string {
  const { carton_quantity: inside, pack_quantity: units, weight_value, weight_unit } = variant;
  if (variant.is_loose) return inside && inside >= BIG ? `sack of ${inside} kg` : '';
  if (inside) return `carton of ${inside}`;
  if (units > 1) return `carton of ${units}`;
  const size = packKg(variant) ?? weight_value * (LITRES[weight_unit as keyof typeof LITRES] ?? 0);
  return size >= BIG ? 'one big pack' : '';
}
