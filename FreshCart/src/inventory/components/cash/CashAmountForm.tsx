import React, { useRef, useState } from 'react';

import { errorMessage } from '../../api';
import { GREEN, INPUT, LABEL } from '../team/styles';

interface CashAmountFormProps {
  label: string;
  button: string;
  start?: number | null;
  /** Throws when it could not be saved. */
  onSave: (amount: number) => Promise<void>;
  onCancel?: () => void;
}

/** One amount of cash. An empty drawer is 0, so nothing typed is not the same as 0. */
export const CashAmountForm: React.FC<CashAmountFormProps> = ({
  label,
  button,
  start,
  onSave,
  onCancel,
}) => {
  const [amount, setAmount] = useState(start == null ? '' : String(start));
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const savingRef = useRef(false);
  const [problem, setProblem] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    if (!/\d/.test(amount)) return setProblem('Enter the amount. Type 0 if the drawer is empty.');
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    try {
      await onSave(Number(amount));
    } catch (error) {
      setProblem(errorMessage(error));
    }
    savingRef.current = false;
    setSaving(false);
  };

  return (
    <form noValidate onSubmit={(e) => void handleSubmit(e)}>
      <label className={LABEL}>
        {label}
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          disabled={saving}
          value={amount}
          placeholder="0"
          onChange={(e) => {
            if (!/^\d{0,8}(\.\d{0,2})?$/.test(e.target.value)) return;
            setAmount(e.target.value);
            setProblem('');
          }}
          className={`${INPUT} font-semibold tabular-nums`}
        />
      </label>
      <button type="submit" disabled={saving} className={`${GREEN} mt-2.5 w-full`}>
        {saving ? 'Saving…' : button}
      </button>
      {problem && (
        <p role="alert" className="mt-2 text-[13px] text-red-700">
          {problem}
        </p>
      )}
      {onCancel && (
        <button
          type="button"
          disabled={saving}
          onClick={onCancel}
          className="mt-2.5 text-[13px] font-semibold text-slate-600 underline underline-offset-2"
        >
          Go back
        </button>
      )}
    </form>
  );
};
