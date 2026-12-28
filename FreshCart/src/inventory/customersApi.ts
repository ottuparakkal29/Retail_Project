import { supabase } from '@/lib/supabase';

import { loadCreditCustomers } from './creditApi';
import { normalisePhone } from './utils/format';

/** Someone who bought from this shop before, at the counter, online or on credit. */
export interface KnownCustomer {
  name: string;
  /** 10 digits, or empty. */
  phone: string;
  owed: number;
}

const LIST_LIMIT = 6;
// The same customer can be on many bills, so more than the list are looked at.
const ROW_LIMIT = 100;

interface CustomerRow {
  customer_name: string | null;
  customer_phone: string | null;
}

/** Customers whose name has a word, or whose phone number, starting with this. Latest first. */
export async function searchCustomers(
  businessId: string,
  field: 'name' | 'phone',
  typed: string
): Promise<KnownCustomer[]> {
  // These characters have a meaning of their own in a filter.
  const words = typed.replace(/[%_*,()."\\]/g, ' ').trim();
  const digits = typed
    .replace(/^\s*\+\s*91/, '')
    .replace(/\D/g, '')
    .replace(/^(?:0|91(?=\d{9}))/, '');
  const text = field === 'name' ? words.toLowerCase() : digits;
  if (!text) return [];

  const find = async (table: 'sales' | 'orders'): Promise<CustomerRow[]> => {
    const rows = supabase
      .from(table)
      .select('customer_name, customer_phone')
      .eq('business_id', businessId);
    const matching =
      field === 'name'
        ? rows.or(`customer_name.ilike."${text}%",customer_name.ilike."% ${text}%"`)
        : rows.like('customer_phone', `${text}%`);
    const { data, error } = await matching
      .order('created_at', { ascending: false })
      .limit(ROW_LIMIT);
    if (error) throw error;
    return data;
  };
  // Only a help while typing: if one place cannot be searched, the others still show.
  const [bills, orders, credit] = await Promise.all([
    find('sales').catch(() => []),
    find('orders').catch(() => []),
    loadCreditCustomers().catch(() => []),
  ]);

  const owedBy = new Map(credit.map(({ phone, owed }) => [phone, owed]));
  const found = new Map<string, KnownCustomer>();
  const add = (name: string, phone: string) => {
    const key = phone || name.toLowerCase();
    if (!found.has(key)) found.set(key, { name, phone, owed: owedBy.get(phone) ?? 0 });
  };
  for (const row of [...bills, ...orders]) {
    const name = row.customer_name?.trim() ?? '';
    const phone = normalisePhone(row.customer_phone ?? '') ?? '';
    if (name || phone) add(name, phone);
  }
  for (const { name, phone } of credit) {
    const isMatch =
      field === 'name' ? ` ${name.toLowerCase()}`.includes(` ${text}`) : phone.startsWith(text);
    if (isMatch) add(name, phone);
  }

  const all = [...found.values()];
  const named = new Set(all.filter(({ phone }) => phone).map(({ name }) => name.toLowerCase()));
  return (
    all
      // Without a number it is most likely the same person as the one with a number.
      .filter(({ name, phone }) => phone || !named.has(name.toLowerCase()))
      .slice(0, LIST_LIMIT)
  );
}
