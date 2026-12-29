import { supabase } from '@/lib/supabase';

import { fetchAll, StockChange } from './api';

/** Items in stock that share one expiry date. */
export interface ExpiryLot {
  id: string;
  variant_id: string;
  /** Without a time, e.g. 2027-03-31. */
  expires_on: string;
  /** How many of them are left. */
  quantity: number;
}

/** What expires first comes first. */
export async function loadExpiryLots(businessId: string): Promise<ExpiryLot[]> {
  try {
    return await fetchAll<ExpiryLot>((from, to) =>
      supabase
        .from('stock_batches')
        .select('id, variant_id, expires_on, quantity')
        .eq('business_id', businessId)
        .not('expires_on', 'is', null)
        .gt('quantity', 0)
        .order('expires_on')
        .order('id')
        .range(from, to)
    );
  } catch (error) {
    // The page still loads before the column is added.
    if ((error as { code?: string }).code === '42703') return [];
    throw error;
  }
}

/** Gives a date to items that are already in stock. */
export async function addExpiryLot(variantId: string, expiresOn: string, quantity: number) {
  const { error } = await supabase.rpc('add_expiry_lot', {
    p_variant_id: variantId,
    p_expires_on: expiresOn,
    p_quantity: quantity,
  });
  if (error) throw error;
}

/** Ends a lot. Thrown away, its items also go out of the stock; otherwise only the date goes. */
export async function endExpiryLot(lotId: string, isThrownAway: boolean) {
  const { data, error } = await supabase.rpc('set_expiry_lot', {
    p_lot_id: lotId,
    p_quantity: 0,
    p_thrown_away: isThrownAway,
  });
  if (error) throw error;
  return data as StockChange | null;
}
