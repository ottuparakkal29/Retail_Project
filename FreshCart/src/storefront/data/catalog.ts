import { supabase } from '@/lib/supabase';

import { Catalog, Product, WeightVariant } from '../types/store';

const PAGE_SIZE = 1000;

interface VariantRow {
  id: string;
  label: string;
  weight_value: number;
  weight_unit: string;
  price: number;
  stock: number;
  /** The rest is missing before the newest SQL file is run. Units inside a box. */
  units?: number;
  is_loose?: boolean;
  /** Bulk prices. */
  tiers?: WeightVariant['tiers'] | null;
  /** A manufacturer sells only lots of this many. */
  step?: number;
}

interface ProductRow {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  image_path: string | null;
  shop_id: string;
  shop_name: string;
  shop_district: string | null;
  variants: VariantRow[];
}

// How much of a kg or litre one unit is, for the "₹ / kg" price. Other units have none.
const BASE_UNITS: Record<string, { factor: number; label: 'kg' | 'L' }> = {
  g: { factor: 0.001, label: 'kg' },
  kg: { factor: 1, label: 'kg' },
  ml: { factor: 0.001, label: 'L' },
  l: { factor: 1, label: 'L' },
};

function toVariant(row: VariantRow): WeightVariant {
  const base = BASE_UNITS[row.weight_unit];
  const { step = 1, units = 1 } = row;
  const lotLabel = row.is_loose ? `Sack of ${step} kg` : `Carton of ${step} × ${row.label}`;
  return {
    id: row.id,
    label: step > 1 ? lotLabel : row.label,
    price: Math.round(row.price * step * 100) / 100,
    lotSize: step,
    basePrice: row.price,
    tiers: row.tiers ?? [],
    // Customers buy whole packs.
    stock: Math.floor(row.stock / step),
    unitPrice: base
      ? { price: Math.round(row.price / (row.weight_value * units * base.factor)), per: base.label }
      : step > 1
        ? { price: row.price, per: 'pack' }
        : undefined,
  };
}

function toProduct(row: ProductRow): Product {
  const variants = row.variants.map(toVariant);
  return {
    id: row.id,
    name: row.name,
    category: row.category ?? 'Groceries',
    shopId: row.shop_id,
    imageUrl: row.image_path
      ? supabase.storage.from('product-images').getPublicUrl(row.image_path).data.publicUrl
      : undefined,
    variants,
    defaultVariantIndex: Math.max(
      0,
      variants.findIndex((v) => v.stock > 0)
    ),
    description: row.description ?? undefined,
  };
}

/** Every product customers can buy, of one shop or of all, with the shops selling them. */
export async function loadCatalog(shopId?: string): Promise<Catalog> {
  const rows: ProductRow[] = [];
  for (;;) {
    const query = supabase.rpc('get_storefront_products');
    const { data, error } = await (shopId ? query.eq('shop_id', shopId) : query).range(
      rows.length,
      rows.length + PAGE_SIZE - 1
    );
    if (error) throw error;
    rows.push(...(data as ProductRow[]));
    if (data.length < PAGE_SIZE) break;
  }
  const shops = new Map(
    rows.map((row) => [
      row.shop_id,
      { id: row.shop_id, name: row.shop_name, district: row.shop_district ?? '' },
    ])
  );
  return { products: rows.map(toProduct), shops: [...shops.values()] };
}
