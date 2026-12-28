import React from 'react';
import { Banknote, HandCoins, Printer, RotateCcw, Smartphone } from 'lucide-react';

import { BillPayment } from '../types/inventory';
import { BillTotals, discountLabel, formatAmount, formatRoundOff } from '../utils/bill';
import { NumberBox } from './NumberBox';

interface BillSummaryProps {
  billNumber: string;
  itemCount: number;
  totals: BillTotals;
  /** On the whole bill, in rupees or percent. */
  discount: number;
  discountIsPercent: boolean;
  payment: BillPayment;
  /** As typed. */
  cash: string;
  saving: boolean;
  canSave: boolean;
  problem: string;
  /** What is shown when the customer pays later. */
  payLater: React.ReactNode;
  /** Resolves to true when saved. */
  onSetDiscount: (discount: number, isPercent: boolean) => Promise<boolean>;
  onPaymentChange: (payment: BillPayment) => void;
  onCashChange: (cash: string) => void;
  onSave: () => void;
  onClear: () => void;
}

const MODES = [
  {
    id: 'upi',
    label: 'GPay / UPI',
    hint: 'QR or Instant',
    Icon: Smartphone,
    icon: 'bg-indigo-50 text-indigo-600',
  },
  {
    id: 'cash',
    label: 'Cash',
    hint: 'Drawer Tender',
    Icon: Banknote,
    icon: 'bg-emerald-100 text-[#15803D]',
  },
  {
    id: 'credit',
    label: 'Pay Later',
    hint: 'All or part on credit',
    Icon: HandCoins,
    icon: 'bg-amber-100 text-amber-800',
  },
] as const;
const DISCOUNT_UNITS = [
  { sign: '%', label: 'Discount in percent', isPercent: true },
  { sign: '₹', label: 'Discount in rupees', isPercent: false },
];
const NOTES = [500, 1000, 2000];

export const BillSummary: React.FC<BillSummaryProps> = ({
  billNumber,
  itemCount,
  totals,
  discount,
  discountIsPercent,
  payment,
  cash,
  saving,
  canSave,
  problem,
  payLater,
  onSetDiscount,
  onPaymentChange,
  onCashChange,
  onSave,
  onClear,
}) => {
  const change = cash === '' ? null : Number(cash) - totals.total;
  const rows = [
    { label: 'Total Items / Units', value: `${itemCount} / ${totals.units}` },
    // Always here: appearing after a discount is typed, they would move the Save button mid-click.
    {
      label: 'Items Total',
      value: `₹${formatAmount(totals.total - totals.roundOff + totals.discount)}`,
    },
    {
      label: discountLabel(discountIsPercent ? discount : null),
      value: `-₹${formatAmount(totals.discount)}`,
    },
    { label: 'Taxable Subtotal', value: `₹${formatAmount(totals.taxable)}` },
    { label: 'CGST', value: `₹${formatAmount(totals.cgst)}` },
    { label: 'SGST', value: `₹${formatAmount(totals.sgst)}` },
  ];
  return (
    <section
      id="bill-summary"
      aria-label="Bill summary"
      className="scroll-mt-4 space-y-3.5 rounded-lg border border-slate-200 bg-white p-4"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3.5">
        <h2 className="text-sm font-semibold text-slate-900">Bill Summary</h2>
        <span className="font-mono text-[11px] font-medium text-[#15803D]">{billNumber}</span>
      </div>

      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-slate-700">Bill Discount</span>
        <div className="flex items-center overflow-hidden rounded-md border border-slate-300 bg-white focus-within:border-[#15803D] focus-within:ring-2 focus-within:ring-[#15803D]/15">
          <NumberBox
            label={`Bill discount in ${discountIsPercent ? 'percent' : 'rupees'}`}
            value={discount}
            disabled={saving || itemCount === 0}
            onSave={(value) => onSetDiscount(value, discountIsPercent)}
            className="w-20 font-semibold disabled:text-slate-400"
          />
          {DISCOUNT_UNITS.map(({ sign, label, isPercent }) => (
            <button
              key={sign}
              type="button"
              aria-label={label}
              aria-pressed={discountIsPercent === isPercent}
              disabled={saving || itemCount === 0}
              onClick={() => {
                if (discountIsPercent !== isPercent) void onSetDiscount(discount, isPercent);
              }}
              className={`h-8 w-9 border-l border-slate-300 text-xs font-semibold transition-colors disabled:opacity-50 ${
                discountIsPercent === isPercent
                  ? 'bg-[#15803D] text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {sign}
            </button>
          ))}
        </div>
      </div>

      <dl className="space-y-2 text-[13px] text-slate-600">
        {rows.map(({ label, value }) => (
          <div key={label} className="flex justify-between gap-3">
            <dt>{label}</dt>
            <dd className="font-medium tabular-nums text-slate-900">{value}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-3 text-[11px] text-[#15803D]">
          <dt>Round Off</dt>
          <dd className="tabular-nums">{formatRoundOff(totals.roundOff)}</dd>
        </div>
      </dl>
      {totals.missing > 0 && (
        <p className="text-xs font-medium text-amber-700">
          {totals.missing} {totals.missing === 1 ? 'item has' : 'items have'} no GST rate
        </p>
      )}

      <div className="flex items-center justify-between gap-3 rounded-md border border-emerald-300 bg-[#F0FDF4] px-3.5 py-2.5 text-[#15803D]">
        <span className="text-xs font-semibold tracking-wide">GRAND TOTAL</span>
        <span className="font-display text-2xl font-bold tabular-nums">
          ₹{formatAmount(totals.total)}
        </span>
      </div>

      <div>
        <p className="text-xs font-medium text-slate-700">Payment Mode</p>
        <div role="group" aria-label="Payment mode" className="mt-2 grid grid-cols-2 gap-2.5">
          {MODES.map(({ id, label, hint, Icon, icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={payment === id}
              disabled={saving}
              onClick={() => onPaymentChange(id)}
              className={`flex items-center gap-2.5 rounded-md border px-2.5 py-2.5 text-left transition-colors last:col-span-2 ${
                payment === id
                  ? 'border-[#15803D] bg-[#F0FDF4]'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${icon}`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-slate-900">{label}</span>
                <span className="block text-[11px] text-slate-500">{hint}</span>
              </span>
            </button>
          ))}
        </div>
      </div>

      {payment === 'credit' ? (
        payLater
      ) : payment === 'cash' ? (
        <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
          <label className="block text-xs font-medium text-slate-700">
            Cash Received (₹)
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              disabled={saving}
              value={cash}
              placeholder="0"
              onChange={(e) => {
                if (/^\d{0,7}(\.\d{0,2})?$/.test(e.target.value)) onCashChange(e.target.value);
              }}
              className="mt-2 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-right text-sm tabular-nums text-slate-900 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/15"
            />
          </label>
          <div className="mt-2 grid grid-cols-4 gap-1.5">
            {[totals.total, ...NOTES].map((amount, index) => (
              <button
                key={index}
                type="button"
                disabled={saving}
                onClick={() => onCashChange(String(amount))}
                className="rounded border border-slate-200 bg-white py-1.5 text-[11px] font-medium tabular-nums text-slate-800 hover:bg-slate-100"
              >
                {index === 0 ? 'Exact' : `₹${amount.toLocaleString('en-IN')}`}
              </button>
            ))}
          </div>
          {change !== null && (
            <p
              className={`mt-2.5 flex justify-between text-[13px] font-semibold tabular-nums ${
                change < 0 ? 'text-red-700' : 'text-slate-900'
              }`}
            >
              <span>{change < 0 ? 'Still to pay' : 'Return Change'}</span>
              <span>₹{formatAmount(Math.abs(change))}</span>
            </p>
          )}
        </div>
      ) : (
        <p className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
          The customer pays to your own GPay or UPI QR code. Check that the money has arrived before
          you save the bill.
        </p>
      )}

      {problem && (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800"
        >
          {problem}
        </p>
      )}

      <div className="space-y-1.5">
        <button
          type="button"
          onClick={onSave}
          disabled={saving || !canSave}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-[#15803D] px-4 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#166534] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Printer className="h-4 w-4" aria-hidden="true" />
          {saving ? 'Saving…' : 'Save & Print Bill'}
        </button>
        <button
          type="button"
          onClick={onClear}
          disabled={saving}
          className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-red-300 hover:text-red-700 disabled:opacity-60"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Clear Bill
        </button>
      </div>
    </section>
  );
};
