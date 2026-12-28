import * as XLSX from 'xlsx';

import { formatDate, formatTime, itemsSummary, paymentLabel, signOf } from './analytics';
import { marginOf } from '../utils/profit';
import type { ProfitReportData } from './buildProfitReport';
import type { SalesAnalytics, TransactionGroup } from './types';

export type Row = Record<string, string | number>;

const round = (value: number, digits = 2) => Number(value.toFixed(digits));

export function addSheet(workbook: XLSX.WorkBook, name: string, rows: Row[], widths: number[]) {
  const sheet = XLSX.utils.json_to_sheet(rows);
  sheet['!cols'] = widths.map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(workbook, sheet, name);
}

/** Downloads the period on screen as an Excel file and returns its name. */
export function exportToExcel(
  analytics: SalesAnalytics,
  groups: TransactionGroup[],
  profit: ProfitReportData
): string {
  const { interval, metrics, salesHistory, topSelling } = analytics;
  const title = interval.charAt(0).toUpperCase() + interval.slice(1);
  const workbook = XLSX.utils.book_new();

  // Two packs can share a name, and columns with the same title would overwrite each other.
  const columnName = (index: number) => {
    const { name } = topSelling[index].product;
    const isRepeated = topSelling.some((s, i) => i !== index && s.product.name === name);
    return isRepeated ? `${name} #${index + 1}` : name;
  };
  const salesRow = (
    period: string,
    revenue: number,
    orders: number,
    units: number,
    product: (index: number) => { revenue: number; units: number }
  ): Row => {
    const row: Row = {
      Period: period,
      'Total Revenue (INR)': round(revenue),
      'Total Orders': orders,
      'Total Units Sold': units,
      'Avg Order Value (INR)': orders > 0 ? round(revenue / orders) : 0,
    };
    topSelling.forEach((_, index) => {
      row[`${columnName(index)} Revenue (INR)`] = round(product(index).revenue);
      row[`${columnName(index)} Units`] = product(index).units;
    });
    return row;
  };
  addSheet(
    workbook,
    'Sales History',
    [
      ...salesHistory.map((point) =>
        salesRow(
          point.fullLabel,
          point.totalRevenue,
          point.totalOrders,
          point.totalUnits,
          (index) => point.products[topSelling[index].product.id] ?? { revenue: 0, units: 0 }
        )
      ),
      salesRow(
        `TOTAL (${title})`,
        metrics.totalRevenue,
        metrics.totalOrders,
        salesHistory.reduce((sum, point) => sum + point.totalUnits, 0),
        (index) => ({
          revenue: topSelling[index].totalRevenue,
          units: topSelling[index].totalUnits,
        })
      ),
    ],
    [24, 20, 14, 16, 20, ...topSelling.flatMap(() => [30, 24])]
  );

  addSheet(
    workbook,
    'Top-Selling Items',
    topSelling.map((series, index) => ({
      Rank: index + 1,
      SKU: series.product.sku,
      Product: series.product.name,
      Category: series.product.category,
      'Units Sold': series.totalUnits,
      'Revenue (INR)': round(series.totalRevenue),
      'Revenue Share (%)':
        metrics.totalRevenue > 0 ? round((series.totalRevenue / metrics.totalRevenue) * 100, 1) : 0,
      'Growth vs Prior (%)': series.growthPercent === null ? '' : round(series.growthPercent, 1),
    })),
    [8, 18, 30, 18, 14, 16, 18, 18]
  );

  if (profit.products.length > 0) {
    addSheet(
      workbook,
      'Profit',
      [...profit.products, { ...profit, name: 'TOTAL', units: '' }].map((row) => ({
        Item: row.name,
        'Units Sold': row.units,
        'Sales before GST (INR)': round(row.sales),
        'Buying Cost before GST (INR)': round(row.cost),
        'Profit (INR)': round(row.profit),
        'Margin (%)': round(marginOf(row) ?? 0, 1),
      })),
      [30, 12, 22, 28, 16, 12]
    );
  }

  addSheet(
    workbook,
    'Transactions',
    groups.flatMap((group): Row[] => [
      {
        Group: group.label,
        'Order ID': 'GROUP SUMMARY',
        Customer: `${group.transactions.length} transactions`,
        Type: '',
        'Payment Method': '',
        Status: '',
        Date: '',
        Items: '',
        'Amount (INR)': round(group.totalAmount),
      },
      ...group.transactions.map((transaction) => ({
        Group: group.label,
        'Order ID': transaction.reference,
        Customer: transaction.customerName,
        Type: transaction.channel,
        'Payment Method':
          transaction.paymentMethod === 'Shop bill' ? '' : paymentLabel(transaction),
        Status: transaction.status,
        Date: `${formatDate(transaction.date)} ${formatTime(transaction.date)}`,
        Items: itemsSummary(transaction),
        'Amount (INR)': round(signOf(transaction) * transaction.totalAmount),
      })),
    ]),
    [24, 20, 26, 14, 16, 12, 22, 40, 16]
  );

  const now = new Date();
  const two = (value: number) => String(value).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  const filename = `FreshCart_Analytics_${title}_${stamp}.xlsx`;
  XLSX.writeFile(workbook, filename);
  return filename;
}
