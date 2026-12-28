import { supabase } from '@/lib/supabase';

import { fetchAll } from './api';
import type { PaymentMode } from './types/inventory';

/** A customer who bought on credit, or whose old balance was added. */
export interface CreditCustomer {
  phone: string;
  name: string;
  /** Billing warns above it. null for no limit. */
  limit: number | null;
  owed: number;
  /** The day of the oldest amount that is not paid yet. */
  owedSince: string | null;
  lastPaymentAt: string | null;
}

export interface CreditEntry {
  id: string;
  /** Bills and old balances add to what is owed; payments and refunds take it off. */
  kind: 'bill' | 'opening' | 'payment' | 'refund';
  amount_rupees: number;
  payment_method: PaymentMode | null;
  note: string | null;
  created_at: string;
  sales: { bill_number: string | null } | null;
  refunds: { refund_number: string } | null;
}

interface CustomerRow {
  phone: string;
  name: string;
  limit_rupees: number | null;
  owed: number;
  owed_since: string | null;
  last_payment_at: string | null;
}

const toCustomer = (row: CustomerRow): CreditCustomer => ({
  phone: row.phone,
  name: row.name,
  limit: row.limit_rupees,
  owed: row.owed,
  owedSince: row.owed_since,
  lastPaymentAt: row.last_payment_at,
});

/** Who owes the most comes first; customers who paid everything come last. */
export async function loadCreditCustomers(): Promise<CreditCustomer[]> {
  const rows = await fetchAll<CustomerRow>((from, to) =>
    supabase.rpc('get_credit_customers').range(from, to)
  );
  return rows.map(toCustomer);
}

/** null for a customer who never had credit. */
export async function loadCreditCustomer(phone: string): Promise<CreditCustomer | null> {
  const { data, error } = await supabase.rpc('get_credit_customers', { p_phone: phone });
  if (error) throw error;
  const [row] = data as CustomerRow[];
  return row ? toCustomer(row) : null;
}

/** Newest first. */
export const loadCreditEntries = (businessId: string, phone: string) =>
  fetchAll<CreditEntry>((from, to) =>
    supabase
      .from('credit_entries')
      .select(
        'id, kind, amount_rupees, payment_method, note, created_at, sales(bill_number), refunds(refund_number)'
      )
      .eq('business_id', businessId)
      .eq('customer_phone', phone)
      .order('created_at', { ascending: false })
      .order('id')
      .range(from, to)
      .overrideTypes<CreditEntry[], { merge: false }>()
  );

export interface NewCreditEntry {
  /** The same for every try, so it is saved only once. */
  id: string;
  kind: 'payment' | 'opening';
  phone: string;
  /** Needed for an old balance. */
  name?: string;
  amount: number;
  payment?: PaymentMode;
  note: string;
}

export async function addCreditEntry(entry: NewCreditEntry) {
  const { error } = await supabase.rpc('add_credit_entry', {
    p_id: entry.id,
    p_phone: entry.phone,
    p_name: entry.name ?? null,
    p_kind: entry.kind,
    p_amount: entry.amount,
    p_payment_method: entry.payment ?? null,
    p_note: entry.note,
  });
  if (error) throw error;
}

/** Only payments and old balances can be deleted. */
export async function deleteCreditEntry(id: string) {
  const { error } = await supabase.rpc('delete_credit_entry', { p_id: id });
  if (error) throw error;
}

export async function setCreditLimit(phone: string, limit: number | null) {
  const { error } = await supabase.rpc('set_credit_limit', { p_phone: phone, p_limit: limit });
  if (error) throw error;
}
