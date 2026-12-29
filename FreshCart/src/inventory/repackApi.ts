import { supabase } from '@/lib/supabase';

import type { StockChange } from './api';

export interface RepackItem {
  variant_id: string;
  name: string;
  label: string;
  quantity: number;
  kg: number;
}

/** Loose goods that were packed. */
export interface Repack {
  id: string;
  loose_variant_id: string;
  loose_name: string;
  used_kg: number;
  items: RepackItem[];
  batch_number: string;
  /** Without a time, e.g. 2026-12-29. */
  packed_on: string;
  expires_on: string | null;
  created_at: string;
}

export interface NewRepack {
  /** The same for every try, so goods are packed only once. */
  requestId: string;
  looseId: string;
  /** A price is saved as the pack's own; without one it keeps the price it has. */
  items: { variantId: string; quantity: number; price?: number }[];
  /** Empty for the next free one. */
  batchNumber: string;
  packedOn: string;
  /** Empty for none. */
  expiresOn: string;
}

export const REPACKS_LIMIT = 30;

/** The latest first. */
export async function loadRepacks(businessId: string): Promise<Repack[]> {
  const { data, error } = await supabase
    .from('repacks')
    .select('*')
    .eq('business_id', businessId)
    .order('created_at', { ascending: false })
    .limit(REPACKS_LIMIT);
  if (error) throw error;
  return data;
}

/** Takes the loose kg out of stock, puts the packs in and saves their prices, or does nothing. */
export async function repackStock(repack: NewRepack) {
  const { data, error } = await supabase.rpc('repack_bulk_stock', {
    p_request_id: repack.requestId,
    p_loose_id: repack.looseId,
    p_items: repack.items.map(({ variantId, quantity, price }) => ({
      variant_id: variantId,
      quantity,
      price,
    })),
    p_batch_number: repack.batchNumber,
    p_packed_on: repack.packedOn,
    p_expires_on: repack.expiresOn || null,
  });
  if (error) throw error;
  return data as { repack: Repack; changes: StockChange[] };
}

/** Says that a pack is packed from a loose item, or that it no longer is. */
export async function linkPack(looseId: string, variantId: string, isLinked: boolean) {
  const { error } = await supabase.rpc('link_packs', {
    p_loose_id: looseId,
    p_pack_ids: [variantId],
    p_is_linked: isLinked,
  });
  if (error) throw error;
}

/** Remembers what was printed on the packs of a batch. */
export async function saveBatch(
  variantIds: string[],
  batchNumber: string,
  packedOn: string,
  expiresOn: string
) {
  const { error } = await supabase.rpc('save_batch', {
    p_variant_ids: variantIds,
    p_batch_number: batchNumber,
    p_packed_on: packedOn,
    p_expires_on: expiresOn || null,
  });
  if (error) throw error;
}

/** The shop's food licence number, or null when it has none saved. */
export async function loadFssai(): Promise<string | null> {
  const { data, error } = await supabase.rpc('get_shop_fssai');
  if (error) throw error;
  return data;
}

export async function saveFssai(number: string) {
  const { error } = await supabase.rpc('set_shop_fssai', { p_number: number });
  if (error) throw error;
}
