import React, { useCallback, useEffect, useRef, useState } from 'react';
import { HandCoins } from 'lucide-react';

import { errorMessage } from '../../api';
import {
  addCreditEntry,
  CreditCustomer,
  CreditEntry,
  deleteCreditEntry,
  loadCreditEntries,
  setCreditLimit,
} from '../../creditApi';
import { PaymentMode } from '../../types/inventory';
import { formatAmount, formatBillTime } from '../../utils/bill';
import { Dialog } from '../team/Dialog';
import { GREEN, INPUT, LABEL, PLAIN } from '../team/styles';
import { useClosing } from '../team/useClosing';

interface CreditDialogProps {
  shopId: string;
  customer: CreditCustomer;
  onClose: () => void;
  /** Loads the customers again. */
  onChanged: () => Promise<void>;
  onSaved: (title: string, description: string) => void;
}

function entryTitle(entry: CreditEntry): string {
  if (entry.kind === 'opening') return 'Old balance';
  if (entry.kind === 'payment')
    return `Paid by ${entry.payment_method === 'cash' ? 'cash' : 'UPI'}`;
  if (entry.kind === 'refund') return `Refund ${entry.refunds?.refund_number ?? ''}`.trim();
  return `Bill ${entry.sales?.bill_number ?? ''}`.trim();
}
const isDebt = ({ kind }: CreditEntry) => kind === 'bill' || kind === 'opening';

/** One customer: taking a payment, the limit, and everything that happened. */
export const CreditDialog: React.FC<CreditDialogProps> = ({
  shopId,
  customer,
  onClose,
  onChanged,
  onSaved,
}) => {
  const { phone, name, owed } = customer;
  const { leaving, close } = useClosing(onClose);
  const [entries, setEntries] = useState<CreditEntry[] | null>(null);
  const [loadProblem, setLoadProblem] = useState('');
  // A new one for each payment; the same for every try of it, so it is saved only once.
  const [paymentId, setPaymentId] = useState(() => crypto.randomUUID());
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMode>('cash');
  const [note, setNote] = useState('');
  const [limit, setLimit] = useState(customer.limit === null ? '' : String(customer.limit));
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const busyRef = useRef(false);
  const [problem, setProblem] = useState('');

  const refresh = useCallback(
    () =>
      loadCreditEntries(shopId, phone).then(
        (loaded) => {
          setEntries(loaded);
          setLoadProblem('');
        },
        (error) => setLoadProblem(errorMessage(error))
      ),
    [shopId, phone]
  );
  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Runs one save at a time, then loads what changed. */
  const run = async (save: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setProblem('');
    try {
      await save();
    } catch (error) {
      setProblem(errorMessage(error));
    }
    await Promise.all([refresh(), onChanged()]);
    busyRef.current = false;
    setBusy(false);
  };

  const handlePay = (e: React.FormEvent) => {
    e.preventDefault();
    const paid = Number(amount);
    if (!(paid > 0)) return setProblem('Enter how much was paid.');
    if (paid > owed) return setProblem(`${name} owes only ₹${formatAmount(owed)}.`);
    void run(async () => {
      await addCreditEntry({
        id: paymentId,
        kind: 'payment',
        phone,
        amount: paid,
        payment: method,
        note,
      });
      setPaymentId(crypto.randomUUID());
      setAmount('');
      setNote('');
      onSaved('Payment saved', `${name} paid ₹${formatAmount(paid)}`);
    });
  };

  const typedLimit = limit === '' ? null : Number(limit);

  return (
    <Dialog title={name} detail={phone} Icon={HandCoins} leaving={leaving} onClose={close}>
      <p
        className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
          owed > 0
            ? 'border-amber-300 bg-amber-50 text-amber-900'
            : 'border-emerald-300 bg-[#F0FDF4] text-[#15803D]'
        }`}
      >
        <span className="text-[13px] font-semibold">{owed > 0 ? 'Owes you' : 'All paid'}</span>
        <span className="font-display text-2xl font-bold tabular-nums">₹{formatAmount(owed)}</span>
      </p>

      {owed > 0 && (
        <form
          noValidate
          onSubmit={handlePay}
          onChange={() => setProblem('')}
          className="mt-5 space-y-3.5"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={LABEL}>
                Money received (₹)
                <input
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  disabled={busy}
                  value={amount}
                  placeholder="0"
                  onChange={(e) =>
                    /^\d{0,8}(\.\d{0,2})?$/.test(e.target.value) && setAmount(e.target.value)
                  }
                  className={`${INPUT} font-semibold tabular-nums`}
                />
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setAmount(String(owed));
                  setProblem('');
                }}
                className="mt-1.5 text-[13px] font-semibold text-[#15803D] underline underline-offset-2"
              >
                Full amount
              </button>
            </div>
            <div>
              <p className={LABEL}>Paid by</p>
              <div role="group" aria-label="Paid by" className="mt-1.5 grid grid-cols-2 gap-2">
                {(['cash', 'upi'] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={method === option}
                    disabled={busy}
                    onClick={() => setMethod(option)}
                    className={`h-11 rounded-xl border px-2 text-[13px] font-semibold transition-colors ${
                      method === option
                        ? 'border-[#15803D] bg-[#F0FDF4] text-[#15803D]'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {option === 'cash' ? 'Cash' : 'UPI'}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <label className={LABEL}>
            Note
            <input
              type="text"
              autoComplete="off"
              maxLength={200}
              disabled={busy}
              value={note}
              placeholder="Optional"
              onChange={(e) => setNote(e.target.value)}
              className={`${INPUT} font-normal`}
            />
          </label>
          <button type="submit" disabled={busy} className={`${GREEN} w-full`}>
            {busy ? 'Saving…' : 'Save Payment'}
          </button>
        </form>
      )}
      {problem && (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-800"
        >
          {problem}
        </p>
      )}

      <form
        noValidate
        className="mt-5 flex items-end gap-2.5 border-t border-slate-200 pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await setCreditLimit(phone, typedLimit);
            onSaved(
              typedLimit === null ? 'Limit removed' : 'Limit saved',
              typedLimit === null ? name : `${name}: ₹${formatAmount(typedLimit)}`
            );
          });
        }}
      >
        <label className={`${LABEL} min-w-0 flex-1`}>
          Credit limit (₹)
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            disabled={busy}
            value={limit}
            placeholder="No limit"
            onChange={(e) => /^\d{0,7}$/.test(e.target.value) && setLimit(e.target.value)}
            className={`${INPUT} font-normal tabular-nums`}
          />
        </label>
        <button type="submit" disabled={busy || typedLimit === customer.limit} className={PLAIN}>
          Save Limit
        </button>
      </form>

      <h3 className="mt-5 text-[13px] font-semibold text-slate-800">History</h3>
      {loadProblem && (
        <p role="alert" className="mt-2 text-[13px] text-red-700">
          {loadProblem}{' '}
          <button type="button" onClick={() => void refresh()} className="font-semibold underline">
            Try again
          </button>
        </p>
      )}
      {!entries && !loadProblem && (
        <p role="status" className="mt-2 text-[13px] text-slate-600">
          Loading…
        </p>
      )}
      <ul aria-label="Credit history" className="mt-2 divide-y divide-slate-200">
        {(entries ?? []).map((entry) => (
          <li key={entry.id} className="py-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-slate-900">{entryTitle(entry)}</p>
                <p className="break-words text-xs tabular-nums text-slate-500">
                  {formatBillTime(entry.created_at)}
                  {entry.note && ` · ${entry.note}`}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p
                  className={`text-sm font-semibold tabular-nums ${
                    isDebt(entry) ? 'text-slate-900' : 'text-[#15803D]'
                  }`}
                >
                  {isDebt(entry) ? '+' : '-'}₹{formatAmount(entry.amount_rupees)}
                </p>
                {(entry.kind === 'payment' || entry.kind === 'opening') && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (deletingId !== entry.id) return setDeletingId(entry.id);
                      setDeletingId(null);
                      void run(async () => {
                        await deleteCreditEntry(entry.id);
                        onSaved('Entry deleted', `${name}: ₹${formatAmount(entry.amount_rupees)}`);
                      });
                    }}
                    onBlur={() => setDeletingId(null)}
                    className={`text-xs font-medium underline underline-offset-2 ${
                      deletingId === entry.id ? 'text-red-700' : 'text-slate-500'
                    }`}
                  >
                    {deletingId === entry.id ? 'Yes, delete it' : 'Delete'}
                  </button>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </Dialog>
  );
};
