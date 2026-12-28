import React, { useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine } from 'lucide-react';

import { errorMessage } from '../../api';
import { addCashEntry, CASH_REASONS, CashDirection, CashReason } from '../../cashApi';
import { formatBillDate } from '../purchases/PurchaseDialog';
import { Dialog } from '../team/Dialog';
import { GREEN, INPUT, LABEL } from '../team/styles';
import { useClosing } from '../team/useClosing';

export interface CashEntryStart {
  direction: CashDirection;
  reason?: CashReason;
  amount?: number;
}

interface CashEntryDialogProps {
  shopId: string;
  date: string;
  start: CashEntryStart;
  onClose: () => void;
  onSaved: (reason: string, amount: number) => void;
}

/** Cash put in the drawer or taken out of it, apart from sales and expenses. */
export const CashEntryDialog: React.FC<CashEntryDialogProps> = ({
  shopId,
  date,
  start,
  onClose,
  onSaved,
}) => {
  const { direction } = start;
  const reasons = Object.entries(CASH_REASONS[direction]) as [CashReason, string][];
  const { leaving, close } = useClosing(onClose);
  // The same for every try, so a second press cannot save it twice.
  const [id] = useState(() => crypto.randomUUID());
  const [reason, setReason] = useState<CashReason | null>(start.reason ?? null);
  const [amount, setAmount] = useState(start.amount ? String(start.amount) : '');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const savingRef = useRef(false);
  const [problem, setProblem] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    if (!reason) return setProblem('Choose what it is for.');
    if (!(Number(amount) > 0)) return setProblem('Enter the amount.');
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    try {
      await addCashEntry(shopId, { id, date, reason, amount: Number(amount), note });
      onSaved(reasons.find(([value]) => value === reason)![1], Number(amount));
      close();
    } catch (error) {
      setProblem(errorMessage(error));
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Dialog
      title={direction === 'in' ? 'Cash In' : 'Cash Out'}
      detail={`${direction === 'in' ? 'Put in' : 'Taken out of'} the drawer · ${formatBillDate(date)}`}
      Icon={direction === 'in' ? ArrowDownToLine : ArrowUpFromLine}
      leaving={leaving}
      onClose={close}
    >
      <form
        noValidate
        onSubmit={(e) => void handleSubmit(e)}
        onChange={() => setProblem('')}
        className="space-y-4"
      >
        <div>
          <p className={LABEL}>What is it for?</p>
          <div role="group" aria-label="What is it for?" className="mt-1.5 grid grid-cols-2 gap-2">
            {reasons.map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={reason === value}
                disabled={saving}
                onClick={() => {
                  setReason(value);
                  setProblem('');
                }}
                className={`min-h-11 rounded-xl border px-2 py-1.5 text-[13px] font-semibold transition-colors ${
                  reason === value
                    ? 'border-[#15803D] bg-[#F0FDF4] text-[#15803D]'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <label className={LABEL}>
          Amount (₹)
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            disabled={saving}
            value={amount}
            placeholder="0"
            onChange={(e) =>
              /^\d{0,8}(\.\d{0,2})?$/.test(e.target.value) && setAmount(e.target.value)
            }
            className={`${INPUT} font-semibold tabular-nums`}
          />
        </label>
        <label className={LABEL}>
          Note
          <input
            type="text"
            autoComplete="off"
            maxLength={200}
            disabled={saving}
            value={note}
            placeholder="Optional"
            onChange={(e) => setNote(e.target.value)}
            className={`${INPUT} font-normal`}
          />
        </label>
        {direction === 'out' && (
          <p className="text-xs text-slate-600">
            For rent, salary, tea and other costs, use Expenses. Cash expenses are taken off here by
            themselves.
          </p>
        )}
        {problem && (
          <p
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-800"
          >
            {problem}
          </p>
        )}
        <button type="submit" disabled={saving} className={`${GREEN} w-full`}>
          {saving ? 'Saving…' : direction === 'in' ? 'Save Cash In' : 'Save Cash Out'}
        </button>
      </form>
    </Dialog>
  );
};
