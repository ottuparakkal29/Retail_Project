import { supabase } from '@/lib/supabase';

import { fetchAll } from './api';

export const EXPENSE_CATEGORIES = [
  'Rent',
  'Salary',
  'Electricity',
  'Transport',
  'Packing',
  'Phone & Internet',
  'Repairs',
  'Tax & Fees',
  'Other',
] as const;

export type ExpensePayment = 'cash' | 'upi' | 'bank';

export const EXPENSE_PAYMENTS: Record<ExpensePayment, string> = {
  cash: 'Cash',
  upi: 'UPI',
  bank: 'Bank',
};

export interface Expense {
  /** Made by the page, so an expense that is sent twice is saved once. */
  id: string;
  category: string;
  amount_rupees: number;
  /** Without a time, e.g. 2026-12-28. */
  expense_date: string;
  payment_method: ExpensePayment;
  note: string | null;
}

/** Every expense of the shop, newest first. */
export const loadExpenses = (businessId: string) =>
  fetchAll<Expense>((from, to) =>
    supabase
      .from('expenses')
      .select('id, category, amount_rupees, expense_date, payment_method, note')
      .eq('business_id', businessId)
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id')
      .range(from, to)
  );

/** Adds an expense, or changes the one with this id. */
export async function saveExpense(businessId: string, expense: Expense) {
  const { error } = await supabase.from('expenses').upsert({ ...expense, business_id: businessId });
  if (error) throw error;
}

export async function deleteExpense(id: string) {
  const { error } = await supabase.from('expenses').delete().eq('id', id);
  if (error) throw error;
}
