import { supabase } from '@/lib/supabase';

/** Why cash was put in the drawer, or taken out of it, by hand. */
export const CASH_REASONS = {
  in: { orders: 'From online orders', added: 'Added to the drawer', other_in: 'Other' },
  out: {
    owner: 'Taken home',
    bank: 'Put in the bank',
    supplier: 'Paid a supplier',
    other_out: 'Other',
  },
} as const;

export type CashDirection = keyof typeof CASH_REASONS;
export type CashReason = keyof (typeof CASH_REASONS)['in'] | keyof (typeof CASH_REASONS)['out'];

export interface CashMove {
  id: string;
  kind: 'refund' | 'credit' | 'expense' | 'entry';
  /** The refund number, the customer, the kind of expense, or a CashReason. */
  label: string;
  note: string | null;
  /** Below 0 when it was taken out. */
  amount: number;
  saved_at: string;
}

export interface CashDay {
  date: string;
  today: string;
  /** null until the cash book is started. */
  opening: number | null;
  /** Typed for this day, instead of carried on from the day before. */
  opening_is_typed: boolean;
  expected: number | null;
  counted: number | null;
  counted_at: string | null;
  changed_after_count: boolean;
  bills: number;
  bill_count: number;
  /** Paid in cash to whoever delivered them. In the drawer only once it is added by hand. */
  orders: number;
  order_count: number;
  /** Everything but the bills, newest first. */
  moves: CashMove[];
}

export interface CashCount {
  cash_date: string;
  expected: number | null;
  counted: number;
}

/** Without a date, today in India. */
export async function loadCashDay(date: string | null): Promise<CashDay> {
  const { data, error } = await supabase.rpc('get_cash_day', { p_date: date });
  if (error) throw error;
  return data as CashDay;
}

/** The last days that were counted, newest first. */
export async function loadCashCounts(): Promise<CashCount[]> {
  const { data, error } = await supabase.rpc('get_cash_counts');
  if (error) throw error;
  return data as CashCount[];
}

/** null takes the morning cash or the count away again. */
export async function setCashDay(date: string, kind: 'opening' | 'counted', amount: number | null) {
  const { error } = await supabase.rpc('set_cash_day', {
    p_date: date,
    p_kind: kind,
    p_amount: amount,
  });
  if (error) throw error;
}

export interface NewCashEntry {
  /** The same for every try, so it is saved only once. */
  id: string;
  date: string;
  reason: CashReason;
  amount: number;
  note: string;
}

export async function addCashEntry(businessId: string, entry: NewCashEntry) {
  const { error } = await supabase.from('cash_entries').upsert(
    {
      id: entry.id,
      business_id: businessId,
      cash_date: entry.date,
      reason: entry.reason,
      amount_rupees: entry.amount,
      note: entry.note.trim() || null,
    },
    { onConflict: 'id', ignoreDuplicates: true }
  );
  if (error) throw error;
}

export async function deleteCashEntry(id: string) {
  const { error } = await supabase.from('cash_entries').delete().eq('id', id);
  if (error) throw error;
}
