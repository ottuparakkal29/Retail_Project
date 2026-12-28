import React, { useRef, useState } from 'react';

import { errorMessage } from '../../api';
import {
  Expense,
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENTS,
  ExpensePayment,
  saveExpense,
} from '../../expensesApi';
import { today } from '../purchases/draft';
import { GREEN, INPUT, LABEL } from '../team/styles';

interface ExpenseFormProps {
  shopId: string;
  /** What the boxes start with. */
  start?: Omit<Expense, 'id'>;
  /** Set to change this expense instead of adding one. */
  id?: string;
  onSaved: (expense: Expense) => void;
  /** More buttons under Save. */
  children?: React.ReactNode;
}

const CHOICE = 'rounded-xl border px-3 text-[13px] font-semibold transition-colors';
const choice = (chosen: boolean) =>
  `${CHOICE} ${
    chosen
      ? 'border-[#15803D] bg-[#F0FDF4] text-[#15803D]'
      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
  }`;

export const ExpenseForm: React.FC<ExpenseFormProps> = ({
  shopId,
  start,
  id: editedId,
  onSaved,
  children,
}) => {
  // The same for every try, so a second press cannot save it twice.
  const [id] = useState(() => editedId ?? crypto.randomUUID());
  const [category, setCategory] = useState(start?.category ?? '');
  const [amount, setAmount] = useState(start ? String(start.amount_rupees) : '');
  const [date, setDate] = useState(() => start?.expense_date ?? today());
  const [payment, setPayment] = useState<ExpensePayment>(start?.payment_method ?? 'cash');
  const [note, setNote] = useState(start?.note ?? '');
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const savingRef = useRef(false);
  const [problem, setProblem] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    if (!category) return setProblem('Choose what it was for.');
    if (!(Number(amount) > 0)) return setProblem('Enter the amount.');
    if (!date) return setProblem('Choose the date.');
    if (date > today()) return setProblem('The date cannot be after today.');
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    const expense: Expense = {
      id,
      category,
      amount_rupees: Number(amount),
      expense_date: date,
      payment_method: payment,
      note: note.trim() || null,
    };
    try {
      await saveExpense(shopId, expense);
      onSaved(expense);
    } catch (error) {
      setProblem(errorMessage(error));
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div>
        <p className={LABEL}>What was it for?</p>
        <div role="group" aria-label="What was it for?" className="mt-1.5 flex flex-wrap gap-2">
          {EXPENSE_CATEGORIES.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={category === name}
              disabled={saving}
              onClick={() => setCategory(name)}
              className={`${choice(category === name)} h-9 whitespace-nowrap`}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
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
          Date
          <input
            type="date"
            max={today()}
            disabled={saving}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={`${INPUT} min-w-0 font-normal`}
          />
        </label>
      </div>
      <div>
        <p className={LABEL}>Paid by</p>
        <div role="group" aria-label="Paid by" className="mt-1.5 grid grid-cols-3 gap-2">
          {(Object.keys(EXPENSE_PAYMENTS) as ExpensePayment[]).map((method) => (
            <button
              key={method}
              type="button"
              aria-pressed={payment === method}
              disabled={saving}
              onClick={() => setPayment(method)}
              className={`${choice(payment === method)} h-10`}
            >
              {EXPENSE_PAYMENTS[method]}
            </button>
          ))}
        </div>
      </div>
      <label className={LABEL}>
        Note
        <input
          type="text"
          autoComplete="off"
          maxLength={200}
          disabled={saving}
          value={note}
          placeholder="Optional, e.g. who you paid"
          onChange={(e) => setNote(e.target.value)}
          className={`${INPUT} font-normal`}
        />
      </label>
      {problem && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-800"
        >
          {problem}
        </p>
      )}
      <button type="submit" disabled={saving} className={`${GREEN} w-full`}>
        {saving ? 'Saving…' : editedId ? 'Save Changes' : 'Save Expense'}
      </button>
      {children}
    </form>
  );
};
