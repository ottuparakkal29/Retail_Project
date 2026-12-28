import * as XLSX from 'xlsx';

import type { Product, ProductVariant } from '../types/inventory';
import { Expense, EXPENSE_PAYMENTS } from '../expensesApi';
import { byCategory, expensesIn, monthLabel, monthOf, sumExpenses } from '../utils/expense';
import { round } from '../utils/gst';
import { signOf } from './analytics';
import { buildProfitReport } from './buildProfitReport';
import { addSheet } from './exportExcel';
import type { Transaction } from './types';

export interface RealProfitData {
  /** Before GST, for items with a buying price. */
  sales: number;
  cost: number;
  itemProfit: number;
  /** Delivery and handling fees and rounding. Tips are for the rider. */
  fees: number;
  expenses: { category: string; amount: number }[];
  expenseTotal: number;
  /** What is left for the shop; negative for a loss. */
  profit: number;
  /** What customers paid for items without a buying price. It is in no other figure. */
  unknownAmount: number;
}

/** What the shop really earned in a month, e.g. 2026-12, after all its costs. */
export function buildRealProfit(
  transactions: Transaction[],
  expenses: Expense[],
  products: Product[],
  variants: ProductVariant[],
  month: string
): RealProfitData {
  const inMonth = transactions.filter((t) => t.status !== 'Cancelled' && monthOf(t.date) === month);
  const items = buildProfitReport(inMonth, products, variants);
  const sales = round(items.sales);
  const cost = round(items.cost);
  const itemProfit = round(sales - cost);
  // The coupon is among the charges too, but it is already off the items.
  const fees = round(
    inMonth.reduce((sum, t) => {
      const tip = t.charges.find(({ label }) => label === 'Rider tip')?.amount ?? 0;
      return sum + signOf(t) * (t.totalAmount - (t.subtotal - t.discount) - tip);
    }, 0)
  );
  const spent = expensesIn(expenses, month);
  const expenseTotal = sumExpenses(spent);
  return {
    sales,
    cost,
    itemProfit,
    fees,
    expenses: byCategory(spent),
    expenseTotal,
    profit: round(itemProfit + fees - expenseTotal),
    unknownAmount: round(items.unknownAmount),
  };
}

/** The statement in lines, the same on the screen and in Excel. Costs are negative. */
export const statementLines = (report: RealProfitData) => [
  { label: 'Sales before GST', amount: report.sales, strong: false },
  { label: 'Buying cost before GST', amount: -report.cost, strong: false },
  { label: 'Profit on items', amount: report.itemProfit, strong: true },
  ...(report.fees === 0
    ? []
    : [{ label: 'Delivery, handling and rounding', amount: report.fees, strong: false }]),
  ...report.expenses.map(({ category, amount }) => ({
    label: category,
    amount: -amount,
    strong: false,
  })),
];

/** Downloads the month's statement with its expenses and returns the file's name. */
export function exportRealProfit(
  report: RealProfitData,
  expenses: Expense[],
  month: string,
  shopName: string
): string {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    ['Real Profit', monthLabel(month)],
    ['Shop', shopName],
    [],
    ['', 'INR'],
    ...statementLines(report).map(({ label, amount }) => [label, amount]),
    [report.profit < 0 ? 'REAL LOSS' : 'REAL PROFIT', report.profit],
    [],
    ...(report.unknownAmount === 0
      ? []
      : [['Not counted: sold items with no buying price', report.unknownAmount]]),
    [
      'Orders not delivered yet are counted; rider tips are not. Expenses count in the month of their date, with their GST.',
    ],
  ]);
  sheet['!cols'] = [{ wch: 46 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(workbook, sheet, 'Real Profit');
  const spent = expensesIn(expenses, month);
  if (spent.length > 0) {
    addSheet(
      workbook,
      'Expenses',
      spent.map((expense) => ({
        Date: expense.expense_date,
        'What for': expense.category,
        'Paid by': EXPENSE_PAYMENTS[expense.payment_method],
        Note: expense.note ?? '',
        'Amount (INR)': expense.amount_rupees,
      })),
      [14, 20, 12, 40, 16]
    );
  }
  const filename = `FreshCart_Real_Profit_${month}.xlsx`;
  XLSX.writeFile(workbook, filename);
  return filename;
}
