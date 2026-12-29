import React, { useEffect, useRef, useState } from 'react';
import { Minus, Plus, Undo2 } from 'lucide-react';

import { errorMessage, refundSale, StockChange } from '../api';
import { loadCreditCustomer } from '../creditApi';
import { PaymentMode, Refund, Sale } from '../types/inventory';
import { billNumber, formatAmount } from '../utils/bill';
import { creditOff, refundAmount, refundLines } from '../utils/refund';
import { round } from '../utils/gst';
import { Dialog } from './team/Dialog';
import { GREEN, INPUT, LABEL, PLAIN } from './team/styles';
import { useClosing } from './team/useClosing';

interface RefundDialogProps {
  sale: Sale;
  onClose: () => void;
  onRefunded: (refund: Refund, changes: StockChange[]) => void;
}

const STEP =
  'flex h-10 w-10 items-center justify-center text-slate-700 transition-colors hover:bg-slate-100 disabled:text-slate-300';

export const RefundDialog: React.FC<RefundDialogProps> = ({ sale, onClose, onRefunded }) => {
  const { leaving, close } = useClosing(onClose);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [payment, setPayment] = useState<PaymentMode>(
    sale.payment_method === 'upi' ? 'upi' : 'cash'
  );
  const [isRestocked, setIsRestocked] = useState(true);
  const [reason, setReason] = useState('');
  const [requestId] = useState(() => crypto.randomUUID());
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const savingRef = useRef(false);
  const [problem, setProblem] = useState('');

  // What the customer still owes; null until it has loaded.
  const creditPhone = sale.credit_rupees ? sale.customer_phone : null;
  const [owed, setOwed] = useState<number | null>(creditPhone ? null : 0);
  useEffect(() => {
    if (!creditPhone) return;
    let cancelled = false;
    loadCreditCustomer(creditPhone).then(
      (customer) => {
        if (!cancelled) setOwed(customer?.owed ?? 0);
      },
      (error) => {
        if (!cancelled) setProblem(errorMessage(error));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [creditPhone]);

  const lines = refundLines(sale);
  const units = Object.values(quantities).reduce((sum, quantity) => sum + quantity, 0);
  const unitsLeft = lines.reduce((sum, { left }) => sum + left, 0);
  const amount = units > 0 ? refundAmount(sale, quantities) : 0;
  // Money that was never paid is not given back.
  const credit = creditOff(sale, amount, owed ?? 0);
  const giveBack = round(amount - credit);

  const handleRefund = async () => {
    if (savingRef.current || units === 0 || owed === null) return;
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    try {
      const { refund, changes } = await refundSale({
        requestId,
        saleId: sale.id,
        items: Object.entries(quantities)
          .filter(([, quantity]) => quantity > 0)
          .map(([variantId, quantity]) => ({ variantId, quantity })),
        amount,
        credit,
        payment,
        isRestocked,
        reason,
      });
      onRefunded(refund, changes);
    } catch (error) {
      setProblem(errorMessage(error));
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Dialog
      title="Refund"
      detail={`${billNumber(sale)} · ${sale.customer_name ?? 'Walk-in Customer'}`}
      Icon={Undo2}
      leaving={leaving}
      onClose={close}
    >
      <div className="flex items-center justify-between gap-3">
        <p className={LABEL}>What came back?</p>
        <button
          type="button"
          disabled={saving}
          onClick={() =>
            setQuantities(
              units === unitsLeft
                ? {}
                : Object.fromEntries(lines.map(({ item, left }) => [item.variant_id, left]))
            )
          }
          className="text-[13px] font-semibold text-[#15803D] underline underline-offset-2"
        >
          {units === unitsLeft ? 'Choose nothing' : 'Return everything'}
        </button>
      </div>
      <ul className="mt-2 divide-y divide-slate-200 border-y border-slate-200">
        {lines.map(({ item, returned, left }) => {
          const quantity = quantities[item.variant_id] ?? 0;
          const change = (to: number) =>
            setQuantities((prev) => ({ ...prev, [item.variant_id]: to }));
          return (
            <li
              key={item.variant_id}
              className="flex items-center justify-between gap-3 py-2.5 tabular-nums"
            >
              <div className="min-w-0">
                <p className="break-words text-[13px] font-semibold">
                  {item.name} <span className="font-normal text-slate-500">{item.label}</span>
                </p>
                <p className="text-xs text-slate-500">
                  {item.quantity} sold{returned > 0 && ` · ${returned} already returned`}
                </p>
              </div>
              <div className="flex shrink-0 items-center overflow-hidden rounded-xl border border-slate-300">
                <button
                  type="button"
                  disabled={saving || quantity === 0}
                  onClick={() => change(quantity - 1)}
                  aria-label={`One less ${item.name}`}
                  className={STEP}
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span
                  aria-label={`${item.name} coming back`}
                  className="w-9 text-center text-sm font-semibold"
                >
                  {quantity}
                </span>
                <button
                  type="button"
                  disabled={saving || quantity >= left}
                  onClick={() => change(quantity + 1)}
                  aria-label={`One more ${item.name}`}
                  className={STEP}
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Choice
          label="Are the items fine?"
          options={[
            { value: true, label: 'Back in stock' },
            { value: false, label: 'Damaged' },
          ]}
          value={isRestocked}
          disabled={saving}
          onChange={setIsRestocked}
        />
        <Choice<PaymentMode>
          label="Give the money by"
          options={[
            { value: 'cash', label: 'Cash' },
            { value: 'upi', label: 'GPay / UPI' },
          ]}
          value={payment}
          disabled={saving}
          onChange={setPayment}
        />
      </div>
      <label className={`${LABEL} mt-4`}>
        Reason
        <input
          type="text"
          autoComplete="off"
          maxLength={200}
          disabled={saving}
          value={reason}
          placeholder="Optional"
          onChange={(e) => setReason(e.target.value)}
          className={`${INPUT} font-normal`}
        />
      </label>

      {creditPhone && (
        <p className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-900">
          <span className="text-[13px] font-semibold">Comes off what they owe</span>
          <span className="font-display text-lg font-bold tabular-nums">
            {owed === null ? '…' : `₹${formatAmount(credit)}`}
          </span>
        </p>
      )}
      <p className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-[#F0FDF4] px-4 py-3 text-[#15803D]">
        <span className="text-[13px] font-semibold">Give back</span>
        <span className="font-display text-2xl font-bold tabular-nums">
          ₹{formatAmount(giveBack)}
        </span>
      </p>
      {problem && (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-800"
        >
          {problem}
        </p>
      )}
      <p className="mt-3 text-xs text-slate-500">A refund cannot be undone.</p>
      <div className="mt-3 flex flex-wrap gap-2.5">
        <button
          type="button"
          disabled={saving || units === 0 || owed === null}
          onClick={() => void handleRefund()}
          className={`${GREEN} flex-1`}
        >
          {saving ? 'Saving…' : `Refund ₹${formatAmount(amount)}`}
        </button>
        <button type="button" disabled={saving} onClick={close} className={`${PLAIN} flex-1`}>
          Go back
        </button>
      </div>
    </Dialog>
  );
};

interface ChoiceProps<T> {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  disabled: boolean;
  onChange: (value: T) => void;
}

export function Choice<T extends string | boolean>({
  label,
  options,
  value,
  disabled,
  onChange,
}: ChoiceProps<T>) {
  return (
    <div>
      <p className={LABEL}>{label}</p>
      <div role="group" aria-label={label} className="mt-1.5 grid grid-cols-2 gap-2">
        {options.map((option) => (
          <button
            key={option.label}
            type="button"
            aria-pressed={value === option.value}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={`h-10 whitespace-nowrap rounded-xl border px-2 text-[13px] font-semibold transition-colors ${
              value === option.value
                ? 'border-[#15803D] bg-[#F0FDF4] text-[#15803D]'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
