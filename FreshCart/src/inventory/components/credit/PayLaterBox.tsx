import React, { useEffect, useState } from 'react';

import { errorMessage } from '../../api';
import { CreditCustomer, loadCreditCustomer } from '../../creditApi';
import { PaymentMode } from '../../types/inventory';
import { formatAmount } from '../../utils/bill';
import { round } from '../../utils/gst';

interface PayLaterBoxProps {
  total: number;
  /** As typed. */
  paidNow: string;
  paidBy: PaymentMode;
  /** Empty until a full phone number is typed. */
  phone: string;
  hasName: boolean;
  disabled: boolean;
  onPaidNowChange: (paidNow: string) => void;
  onPaidByChange: (paidBy: PaymentMode) => void;
}

/** How much of the bill is paid now, and what the customer owes after it. */
export const PayLaterBox: React.FC<PayLaterBoxProps> = ({
  total,
  paidNow,
  paidBy,
  phone,
  hasName,
  disabled,
  onPaidNowChange,
  onPaidByChange,
}) => {
  const [known, setKnown] = useState<{
    phone: string;
    customer: CreditCustomer | null;
    problem: string;
  } | null>(null);
  useEffect(() => {
    if (!phone) return;
    let cancelled = false;
    loadCreditCustomer(phone).then(
      (customer) => {
        if (!cancelled) setKnown({ phone, customer, problem: '' });
      },
      (error) => {
        if (!cancelled) setKnown({ phone, customer: null, problem: errorMessage(error) });
      }
    );
    return () => {
      cancelled = true;
    };
  }, [phone]);

  const current = known?.phone === phone ? known : null;
  const owed = current?.customer?.owed ?? 0;
  const limit = current?.customer?.limit ?? null;
  const later = Math.max(0, round(total - Number(paidNow)));
  const after = round(owed + later);
  const isOver = limit !== null && after > limit;

  return (
    <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
      <div className="grid grid-cols-2 gap-2.5">
        <label className="block text-xs font-medium text-slate-700">
          Paid now (₹)
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            disabled={disabled}
            value={paidNow}
            placeholder="0"
            onChange={(e) => {
              if (/^\d{0,7}(\.\d{0,2})?$/.test(e.target.value)) onPaidNowChange(e.target.value);
            }}
            className="mt-2 h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-right text-sm tabular-nums text-slate-900 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/15"
          />
        </label>
        <div>
          <p className="text-xs font-medium text-slate-700">Paid by</p>
          <div
            role="group"
            aria-label="Paid now by"
            className="mt-2 grid h-9 grid-cols-2 overflow-hidden rounded-md border border-slate-300"
          >
            {(['cash', 'upi'] as const).map((method) => (
              <button
                key={method}
                type="button"
                aria-pressed={paidBy === method}
                disabled={disabled}
                onClick={() => onPaidByChange(method)}
                className={`text-xs font-semibold transition-colors ${
                  paidBy === method
                    ? 'bg-[#15803D] text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-100'
                }`}
              >
                {method === 'cash' ? 'Cash' : 'UPI'}
              </button>
            ))}
          </div>
        </div>
      </div>
      <dl className="mt-3 space-y-1 text-[13px] tabular-nums text-slate-600">
        <div className="flex justify-between gap-3">
          <dt>Already owes</dt>
          <dd>{phone && !current ? '…' : `₹${formatAmount(owed)}`}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>This bill, paid later</dt>
          <dd>₹{formatAmount(later)}</dd>
        </div>
        <div className="flex justify-between gap-3 font-semibold text-slate-900">
          <dt>Owes after this bill</dt>
          <dd>₹{formatAmount(after)}</dd>
        </div>
      </dl>
      <p
        role="status"
        className={`mt-2 min-h-8 text-xs ${
          !phone || !hasName || isOver || current?.problem
            ? 'font-medium text-amber-700'
            : 'text-slate-500'
        }`}
      >
        {!phone || !hasName
          ? 'Type the customer’s name and phone number at the top of this page.'
          : current?.problem
            ? 'What this customer already owes could not be loaded.'
            : isOver
              ? `This is over the limit of ₹${formatAmount(limit)} for this customer.`
              : limit !== null
                ? `Limit for this customer: ₹${formatAmount(limit)}.`
                : 'It is added to Customer Credit.'}
      </p>
    </div>
  );
};
