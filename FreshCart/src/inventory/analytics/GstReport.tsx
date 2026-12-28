import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';

import { errorMessage } from '../api';
import type { HsnCode, ToastMessage } from '../types/inventory';
import { formatRupees } from '../utils/format';
import { buildGstReport, exportGstReport } from './buildGstReport';
import type { Transaction } from './types';

interface GstReportProps {
  transactions: Transaction[];
  hsnCodes: HsnCode[];
  shopName: string;
  gstin: string | null;
  onToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

const monthStart = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1).getTime();

const FIRST_CELL = 'px-5 py-3 text-left sm:px-6';
const CELL = 'px-5 py-3 text-right sm:px-6';

/** One month's GST by rate, with an Excel file for the accountant. */
export function GstReport({ transactions, hsnCodes, shopName, gstin, onToast }: GstReportProps) {
  // This month, and every month with sales, newest first.
  const months = useMemo(
    () => [...new Set([monthStart(new Date()), ...transactions.map((t) => monthStart(t.date))])],
    [transactions]
  );
  const [chosen, setChosen] = useState<number | null>(null);
  const month = chosen ?? months[0];
  const report = useMemo(
    () => buildGstReport(transactions, new Date(month)),
    [transactions, month]
  );
  const { totals, missing } = report;

  const handleDownload = () => {
    try {
      const file = exportGstReport(report, new Date(month), hsnCodes, shopName, gstin);
      onToast({ type: 'success', title: 'GST report downloaded', description: file });
    } catch (error) {
      onToast({ type: 'error', title: 'Download failed', description: errorMessage(error) });
    }
  };

  return (
    <section
      id="gst-report"
      aria-labelledby="gst-report-heading"
      className="scroll-mt-24 rounded-xl border border-[#E5E7EB] bg-[#FFFFFF]"
    >
      <div className="flex flex-col gap-4 border-b border-[#E5E7EB] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <h2
            id="gst-report-heading"
            className="font-display text-lg font-semibold tracking-tight text-[#1C1917]"
          >
            GST Report
          </h2>
          <p className="mt-1 text-sm text-[#57534E]">
            Shop bills and delivered orders, for your accountant
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={month}
            onChange={(e) => setChosen(Number(e.target.value))}
            aria-label="GST report month"
            className="min-h-[40px] rounded-lg border border-[#E5E7EB] bg-[#FAFAF9] px-3 text-sm text-[#1C1917] focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/15"
          >
            {months.map((value) => (
              <option key={value} value={value}>
                {new Date(value).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleDownload}
            disabled={report.billCount + report.refundCount === 0}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#15803D] px-4 text-sm font-medium text-white transition-colors hover:bg-[#166534] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D] focus-visible:ring-offset-2 disabled:bg-[#E5E7EB] disabled:text-[#57534E]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Download Excel
          </button>
        </div>
      </div>

      {report.byRate.length === 0 ? (
        <p className="px-6 py-10 text-center text-sm text-[#57534E]">
          {report.billCount + report.refundCount === 0
            ? 'No completed sales in this month.'
            : 'No sales in this month have GST recorded.'}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm tabular-nums text-[#1C1917]">
            <thead>
              <tr className="border-b border-[#E5E7EB] text-xs text-[#57534E]">
                <th className={`${FIRST_CELL} font-medium`}>GST rate</th>
                <th className={`${CELL} font-medium`}>Before GST</th>
                <th className={`${CELL} font-medium`}>CGST</th>
                <th className={`${CELL} font-medium`}>SGST</th>
                <th className={`${CELL} font-medium`}>With GST</th>
              </tr>
            </thead>
            <tbody>
              {report.byRate.map((row) => (
                <tr key={row.rate} className="border-b border-[#F3F4F6]">
                  <td className={FIRST_CELL}>{row.rate}%</td>
                  <td className={CELL}>{formatRupees(row.taxable)}</td>
                  <td className={CELL}>{formatRupees(row.cgst)}</td>
                  <td className={CELL}>{formatRupees(row.sgst)}</td>
                  <td className={CELL}>{formatRupees(row.total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td className={FIRST_CELL}>Total</td>
                <td className={CELL}>{formatRupees(totals.taxable)}</td>
                <td className={CELL}>{formatRupees(totals.cgst)}</td>
                <td className={CELL}>{formatRupees(totals.sgst)}</td>
                <td className={CELL}>{formatRupees(totals.total)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {(missing.length > 0 ||
        report.refundCount > 0 ||
        report.pendingCount > 0 ||
        report.otherCharges > 0) && (
        <ul className="space-y-1.5 border-t border-[#E5E7EB] px-5 py-4 text-sm text-[#57534E] sm:px-6">
          {missing.length > 0 && (
            <li className="font-medium text-[#B45309]">
              Not in these totals: {formatRupees(report.missingAmount)} of items sold with no GST
              set.
            </li>
          )}
          {report.refundCount > 0 && (
            <li>{formatRupees(report.refundAmount)} of refunds is already taken off.</li>
          )}
          {report.otherCharges > 0 && (
            <li>
              {formatRupees(report.otherCharges)} of delivery, handling and tips has no GST worked
              out.
            </li>
          )}
          {report.pendingCount > 0 && (
            <li>
              {report.pendingCount} {report.pendingCount === 1 ? 'order is' : 'orders are'} not
              delivered yet, so not counted.
            </li>
          )}
        </ul>
      )}
    </section>
  );
}
