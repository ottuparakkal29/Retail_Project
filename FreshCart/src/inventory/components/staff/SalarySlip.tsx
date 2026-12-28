import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, CheckCircle2, Copy, Printer, X } from 'lucide-react';

import { loadShopReceiptDetails } from '../../api';
import type { PayrollEntry, SalarySlipData } from '../../staffApi';
import type { ShopReceiptDetails } from '../../types/inventory';
import { formatBillTime } from '../../utils/bill';
import { monthLabel } from '../../utils/expense';
import { formatINR, formatPhone, PAYMENT_LABELS } from '../../utils/payroll';
import '../receipt.css';

interface SalarySlipProps {
  shopName: string;
  month: string;
  /** Paid, so with its slip. */
  entry: PayrollEntry & { slip: SalarySlipData; paid_at: string };
  onClose: () => void;
}

const days = (amount: number) => `${amount} ${amount === 1 ? 'day' : 'days'}`;

/** The lines between the rate and the total, the same on the screen and when copied. */
function slipLines(slip: SalarySlipData): [string, string][] {
  return [
    slip.salary_type === 'daily'
      ? [`Days Worked (${slip.days} × ${formatINR(slip.rate)})`, formatINR(slip.gross)]
      : slip.is_leave_paid
        ? [`Leave (${days(slip.days)}, paid leave)`, '₹0']
        : [`Unpaid Leave Deduction (${days(slip.days)})`, `−${formatINR(slip.deduction)}`],
    ['Advance Deducted', `−${formatINR(slip.advance)}`],
  ];
}

export const SalarySlip: React.FC<SalarySlipProps> = ({ shopName, month, entry, onClose }) => {
  const { slip } = entry;
  const [shop, setShop] = useState<ShopReceiptDetails | null>(null);
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);
  const isDaily = slip.salary_type === 'daily';
  const rate = `${formatINR(slip.rate)}${isDaily ? '/day' : '/mo'}`;

  useEffect(() => {
    // Without it the slip only misses the address.
    loadShopReceiptDetails().then(setShop, () => {});
  }, []);
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const handleCopy = () => {
    const text = [
      `${shopName}: Salary Payment Receipt`,
      `Receipt: ${slip.number}`,
      `Month: ${monthLabel(month)}`,
      `Employee: ${slip.name} (${slip.role})`,
      `Phone: ${formatPhone(slip.phone)}`,
      `Rate: ${rate}`,
      ...slipLines(slip).map(([label, value]) => `${label}: ${value}`),
      `Net Paid: ${formatINR(slip.net)} by ${PAYMENT_LABELS[entry.payment_method]}`,
      `Paid At: ${formatBillTime(entry.paid_at)}`,
    ].join('\n');
    navigator.clipboard.writeText(text).then(
      () => setCopied('yes'),
      () => setCopied('failed')
    );
  };

  // Outside the page, so that printing can hide the page and keep the slip.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="salary-slip-title"
      onClick={onClose}
      className="inventory-app receipt-drawer fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px] print:bg-white print:p-0"
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="thermal-receipt no-scrollbar max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#E5E7EB] bg-white p-5 text-[#1C1917] shadow-2xl sm:p-6 print:max-h-none print:shadow-none"
      >
        <div className="flex items-start justify-between gap-3 border-b border-dashed border-[#D6D3D1] pb-4">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#15803D]">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Salary Payment Receipt
            </span>
            <h2 id="salary-slip-title" className="mt-1 break-words text-lg font-bold">
              {shopName}
            </h2>
            {/* Its room is kept while it loads, so nothing jumps. */}
            <p className="min-h-4 break-words text-xs text-[#78716C]">{shop?.address}</p>
          </div>
          <button
            type="button"
            aria-label="Close receipt"
            onClick={onClose}
            className="no-print flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#78716C] hover:bg-[#F5F5F4]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
          <div>
            <dt className="text-[10px] text-[#78716C]">Receipt No.</dt>
            <dd className="font-mono font-bold tabular-nums">{slip.number}</dd>
          </div>
          <div className="text-right">
            <dt className="text-[10px] text-[#78716C]">Pay Period</dt>
            <dd className="font-semibold">{monthLabel(month)}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[10px] text-[#78716C]">Employee</dt>
            <dd className="break-words font-bold">{slip.name}</dd>
            <dd className="text-[11px] text-[#57534E]">{slip.role}</dd>
          </div>
          <div className="text-right">
            <dt className="text-[10px] text-[#78716C]">Paid Via</dt>
            <dd className="font-semibold text-[#15803D]">{PAYMENT_LABELS[entry.payment_method]}</dd>
            <dd className="text-[11px] tabular-nums text-[#78716C]">
              {formatBillTime(entry.paid_at)}
            </dd>
          </div>
        </dl>

        <dl className="mt-5 space-y-2 border-y border-dashed border-[#D6D3D1] py-4 text-xs">
          {[
            [`Base Rate (${isDaily ? 'Daily Wage' : 'Monthly Fixed'})`, rate],
            ...slipLines(slip),
          ].map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3">
              <dt className="text-[#57534E]">{label}</dt>
              <dd
                className={`whitespace-nowrap font-mono font-semibold tabular-nums ${
                  label === 'Advance Deducted' ? 'text-[#B45309]' : ''
                }`}
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>

        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3">
          <span className="text-xs font-bold text-[#14532D]">Net Salary Paid</span>
          <span className="font-mono text-xl font-bold tabular-nums text-[#15803D]">
            {formatINR(slip.net)}
          </span>
        </div>
        <p className="no-print mt-3 text-center text-[11px] text-[#78716C]">
          {slip.net > 0
            ? 'Saved as a Salary expense, in your Day Book and Profit & Loss.'
            : 'The advance was the whole salary, so no money was paid now.'}
        </p>

        <div className="no-print mt-5 flex items-center gap-2">
          <button
            type="button"
            autoFocus
            onClick={() => window.print()}
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#15803D] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#166534]"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Print Receipt
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex h-10 min-w-24 items-center justify-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-4 text-xs font-semibold transition-colors hover:bg-[#F5F5F4]"
          >
            {copied === 'yes' ? (
              <Check className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {copied === 'yes' ? 'Copied' : copied === 'failed' ? 'Not copied' : 'Copy'}
          </button>
        </div>
      </aside>
    </div>,
    document.body
  );
};
