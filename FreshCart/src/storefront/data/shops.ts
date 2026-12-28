import { supabase } from '@/lib/supabase';

import { Shop } from '../types/store';

const PAGE_SIZE = 1000;

/** An open shop, as the signed-in customer sees it. */
export interface ShopListing extends Shop {
  /** Retailer, Wholesaler or Manufacturer. */
  type: string;
  taluk: string;
  village: string;
  productCount: number;
  /** It billed this customer, had an order from them, or was added by them. */
  isLinked: boolean;
}

interface ShopRow {
  id: string;
  name: string;
  type: string | null;
  district: string | null;
  taluk: string | null;
  village: string | null;
  product_count: number;
  is_linked: boolean;
}

/** Every open shop, the customer's own shops first. */
export async function loadShops(): Promise<ShopListing[]> {
  const rows: ShopRow[] = [];
  for (;;) {
    const { data, error } = await supabase
      .rpc('get_customer_shops')
      .range(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data as ShopRow[]));
    if (data.length < PAGE_SIZE) break;
  }
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type ?? '',
    district: row.district ?? '',
    taluk: row.taluk ?? '',
    village: row.village ?? '',
    productCount: row.product_count,
    isLinked: row.is_linked,
  }));
}

export async function addShop(id: string) {
  const { error } = await supabase.rpc('add_customer_shop', { p_business_id: id });
  if (error) throw error;
}

export const placeOf = (shop: ShopListing) =>
  [shop.village, shop.taluk, shop.district].filter(Boolean).join(', ') || 'Kerala';
