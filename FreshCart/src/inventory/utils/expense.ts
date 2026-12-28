import type { Expense } from '../expensesApi';
import { round } from './gst';

/** The month of a day on this device, e.g. 2026-12. */
export const monthOf = (date: Date) => date.toLocaleDateString('en-CA').slice(0, 7);

/** For example "December 2026". */
export const monthLabel = (month: string) =>
  new Date(`${month}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

export const expensesIn = (expenses: Expense[], month: string) =>
  expenses.filter((expense) => expense.expense_date.startsWith(month));

export const sumExpenses = (expenses: Expense[]) =>
  round(expenses.reduce((sum, expense) => sum + expense.amount_rupees, 0));

/** The total of each category, biggest first. */
export function byCategory(expenses: Expense[]): { category: string; amount: number }[] {
  const totals = new Map<string, number>();
  for (const { category, amount_rupees } of expenses)
    totals.set(category, (totals.get(category) ?? 0) + amount_rupees);
  return [...totals]
    .map(([category, amount]) => ({ category, amount: round(amount) }))
    .sort((a, b) => b.amount - a.amount);
}
