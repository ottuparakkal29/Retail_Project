import * as XLSX from 'xlsx';

import type { HsnCode } from '../types/inventory';
import { calculateItemGst, round, shareOut, spreadDiscount } from '../utils/gst';
import { formatDate, signOf } from './analytics';
import { addSheet } from './exportExcel';
import type { Transaction } from './types';

interface GstAmounts {
  /** Without GST. */
  taxable: number;
  cgst: number;
  sgst: number;
  /** With GST. */
  total: number;
}

export interface GstReportData {
  byRate: (GstAmounts & { rate: number })[];
  byHsn: (GstAmounts & { rate: number; hsnCode: string; units: number })[];
  /** One row for each rate on a bill. */
  bills: (GstAmounts & { rate: number; transaction: Transaction })[];
  totals: GstAmounts;
  /** Items sold without a GST rate, which the figures above leave out. */
  missing: { transaction: Transaction; name: string; amount: number }[];
  missingAmount: number;
  /** Without the refunds. */
  billCount: number;
  refundCount: number;
  refundAmount: number;
  /** Delivery, handling, tips and round-off. */
  otherCharges: number;
  /** Everything customers paid. */
  salesAmount: number;
  /** Orders that are not delivered yet, so not in any figure. */
  pendingCount: number;
}

const ZERO: GstAmounts = { taxable: 0, cgst: 0, sgst: 0, total: 0 };

const plus = (a: GstAmounts, b: GstAmounts): GstAmounts => ({
  taxable: round(a.taxable + b.taxable),
  cgst: round(a.cgst + b.cgst),
  sgst: round(a.sgst + b.sgst),
  total: round(a.total + b.total),
});

const times = (sign: number, a: GstAmounts): GstAmounts => ({
  taxable: sign * a.taxable,
  cgst: sign * a.cgst,
  sgst: sign * a.sgst,
  total: sign * a.total,
});

/** The GST of one month's completed sales. The GST of each bill is what its receipt shows. */
export function buildGstReport(all: Transaction[], month: Date): GstReportData {
  const inMonth = all.filter(
    ({ date }) =>
      date.getFullYear() === month.getFullYear() && date.getMonth() === month.getMonth()
  );
  const sales = inMonth.filter((t) => t.status === 'Completed').reverse();

  const byRate = new Map<number, GstReportData['byRate'][number]>();
  const byHsn = new Map<string, GstReportData['byHsn'][number]>();
  const bills: GstReportData['bills'] = [];
  const missing: GstReportData['missing'] = [];

  for (const transaction of sales) {
    // Worked out as on the bill and then turned around, so a full refund cancels it exactly.
    const sign = signOf(transaction);
    const items = spreadDiscount(
      transaction.items.map((item) => ({ ...item, amount: item.lineTotal, rate: item.gstRate })),
      transaction.discount
    );
    const rates = new Map<number, typeof items>();
    for (const item of items) {
      if (item.rate === null || item.rate === undefined) {
        const name = `${item.name} ${item.packSize}`.trim();
        missing.push({ transaction, name, amount: sign * round(item.amount) });
      } else rates.set(item.rate, [...(rates.get(item.rate) ?? []), item]);
    }

    for (const [rate, rateItems] of [...rates].sort(([a], [b]) => a - b)) {
      const amounts = rateItems.map((item) => item.amount);
      const gst = calculateItemGst({
        price: amounts.reduce((sum, amount) => sum + amount, 0),
        gstRate: rate,
      });
      const signed = times(sign, gst);
      bills.push({ transaction, ...plus(ZERO, signed), rate });
      byRate.set(rate, { ...plus(byRate.get(rate) ?? ZERO, signed), rate });

      // The bill's GST is shared between its items, so this list adds up to the same totals.
      const halves = shareOut(gst.cgst, amounts);
      rateItems.forEach((item, index) => {
        const hsnCode = item.hsnCode ?? '';
        const key = `${hsnCode} ${rate}`;
        const row = byHsn.get(key);
        const half = halves[index];
        byHsn.set(key, {
          ...plus(
            row ?? ZERO,
            times(sign, {
              taxable: amounts[index] - 2 * half,
              cgst: half,
              sgst: half,
              total: amounts[index],
            })
          ),
          rate,
          hsnCode,
          units: (row?.units ?? 0) + sign * item.quantity,
        });
      });
    }
  }

  const totals = [...byRate.values()].reduce(plus, ZERO);
  const missingAmount = round(missing.reduce((sum, item) => sum + item.amount, 0));
  const salesAmount = round(sales.reduce((sum, t) => sum + signOf(t) * t.totalAmount, 0));
  const refunds = sales.filter((t) => signOf(t) < 0);
  return {
    byRate: [...byRate.values()].sort((a, b) => a.rate - b.rate),
    byHsn: [...byHsn.values()].sort(
      (a, b) => a.hsnCode.localeCompare(b.hsnCode) || a.rate - b.rate
    ),
    bills,
    totals,
    missing,
    missingAmount,
    billCount: sales.length - refunds.length,
    refundCount: refunds.length,
    refundAmount: round(refunds.reduce((sum, t) => sum + t.totalAmount, 0)),
    otherCharges: round(
      sales.reduce((sum, t) => sum + signOf(t) * (t.totalAmount - t.subtotal + t.discount), 0)
    ),
    salesAmount,
    pendingCount: inMonth.filter((t) => t.status === 'Pending').length,
  };
}

/** Downloads the month's report for the accountant and returns the file's name. */
export function exportGstReport(
  report: GstReportData,
  month: Date,
  hsnCodes: HsnCode[],
  shopName: string,
  gstin: string | null
): string {
  const amounts = (row: GstAmounts) => ({
    'Taxable Value (INR)': row.taxable,
    'CGST (INR)': row.cgst,
    'SGST (INR)': row.sgst,
    'Total GST (INR)': round(row.cgst + row.sgst),
    'Total with GST (INR)': row.total,
  });
  const amountWidths = [20, 14, 14, 16, 20];
  const monthName = month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const workbook = XLSX.utils.book_new();

  const summary = XLSX.utils.aoa_to_sheet([
    ['GST Report', monthName],
    ['Shop', shopName],
    ['GSTIN', gstin ?? 'Not saved'],
    ['Bills and delivered orders', report.billCount],
    ['Refunds (credit notes), already taken off', report.refundCount, report.refundAmount],
    [],
    ['GST Rate', ...Object.keys(amounts(ZERO))],
    ...report.byRate.map((row) => [`${row.rate}%`, ...Object.values(amounts(row))]),
    ['TOTAL', ...Object.values(amounts(report.totals))],
    [],
    ['How this matches total sales', 'INR'],
    ['Items with GST set', report.totals.total],
    ['Items with no GST set', report.missingAmount],
    ['Delivery, handling, tips and round-off (no GST worked out)', report.otherCharges],
    ['Total sales', report.salesAmount],
    [],
    ['Cancelled orders and orders not delivered yet are left out. Orders count in the month they were placed.'],
    ['Refunds count in the month they were given and are negative in By Bill.'],
    ['Discounts are taken off before the GST is worked out.'],
  ]);
  summary['!cols'] = [46, ...amountWidths].map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(workbook, summary, 'Summary');

  addSheet(
    workbook,
    'By HSN',
    report.byHsn.map((row) => ({
      'HSN Code': row.hsnCode,
      Description: hsnCodes.find((item) => item.hsn_code === row.hsnCode)?.description ?? '',
      'GST Rate (%)': row.rate,
      'Units Sold': row.units,
      ...amounts(row),
    })),
    [12, 46, 14, 12, ...amountWidths]
  );
  addSheet(
    workbook,
    'By Bill',
    report.bills.map(({ transaction, ...row }) => ({
      Date: formatDate(transaction.date),
      'Bill or Order No': transaction.reference,
      Customer: transaction.customerName,
      Type: transaction.channel,
      'GST Rate (%)': row.rate,
      ...amounts(row),
    })),
    [14, 22, 26, 16, 14, ...amountWidths]
  );
  if (report.missing.length > 0) {
    addSheet(
      workbook,
      'No GST Set',
      report.missing.map(({ transaction, name, amount }) => ({
        Date: formatDate(transaction.date),
        'Bill or Order No': transaction.reference,
        Item: name,
        'Amount (INR)': amount,
      })),
      [14, 22, 36, 16]
    );
  }

  const monthNumber = String(month.getMonth() + 1).padStart(2, '0');
  const filename = `FreshCart_GST_${month.getFullYear()}-${monthNumber}.xlsx`;
  XLSX.writeFile(workbook, filename);
  return filename;
}
