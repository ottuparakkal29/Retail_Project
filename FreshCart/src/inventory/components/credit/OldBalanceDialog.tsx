import React, { useRef, useState } from 'react';
import { NotebookPen } from 'lucide-react';

import { errorMessage } from '../../api';
import { addCreditEntry } from '../../creditApi';
import { normalisePhone } from '../../utils/format';
import { Dialog } from '../team/Dialog';
import { GREEN, INPUT, LABEL } from '../team/styles';
import { useClosing } from '../team/useClosing';

interface OldBalanceDialogProps {
  onClose: () => void;
  onSaved: (name: string, amount: number) => void;
}

/** For what customers owed before the shop used FreshCart. */
export const OldBalanceDialog: React.FC<OldBalanceDialogProps> = ({ onClose, onSaved }) => {
  const { leaving, close } = useClosing(onClose);
  // The same for every try, so a second press cannot save it twice.
  const [id] = useState(() => crypto.randomUUID());
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const savingRef = useRef(false);
  const [problem, setProblem] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    const digits = normalisePhone(phone);
    if (!name.trim()) return setProblem('Enter the customer’s name.');
    if (!digits) return setProblem('Enter a 10-digit phone number.');
    if (!(Number(amount) > 0)) return setProblem('Enter how much they owe.');
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    try {
      await addCreditEntry({
        id,
        kind: 'opening',
        phone: digits,
        name,
        amount: Number(amount),
        note,
      });
      onSaved(name.trim(), Number(amount));
      close();
    } catch (error) {
      setProblem(errorMessage(error));
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Dialog
      title="Add Old Balance"
      detail="What a customer already owes, from your notebook"
      Icon={NotebookPen}
      leaving={leaving}
      onClose={close}
    >
      <form
        noValidate
        onSubmit={(e) => void handleSubmit(e)}
        onChange={() => setProblem('')}
        className="space-y-4"
      >
        <label className={LABEL}>
          Customer name
          <input
            type="text"
            autoComplete="off"
            maxLength={100}
            disabled={saving}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={`${INPUT} font-normal`}
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className={LABEL}>
            Phone number
            <input
              type="tel"
              autoComplete="off"
              disabled={saving}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className={`${INPUT} font-normal tabular-nums`}
            />
          </label>
          <label className={LABEL}>
            Owes (₹)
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
        </div>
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
        {problem && (
          <p
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-800"
          >
            {problem}
          </p>
        )}
        <button type="submit" disabled={saving} className={`${GREEN} w-full`}>
          {saving ? 'Saving…' : 'Save Old Balance'}
        </button>
      </form>
    </Dialog>
  );
};
