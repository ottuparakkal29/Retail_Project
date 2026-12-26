import React, { useState } from 'react';

import { isHandheld } from '../utils/device';
import { normalisePhone } from '../utils/format';

interface CustomerFormProps {
  initialName: string;
  initialPhone: string;
  submitLabel: string;
  /** One field per line, for a narrow column. */
  stacked?: boolean;
  /** Shown as a second button when given. */
  onSkip?: () => Promise<void>;
  onSubmit: (name: string, phone: string) => Promise<void>;
}

const INPUT_CLASS =
  'mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15';

export const CustomerForm: React.FC<CustomerFormProps> = ({
  initialName,
  initialPhone,
  submitLabel,
  stacked = false,
  onSkip,
  onSubmit,
}) => {
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async (action: () => Promise<void>) => {
    setProblem('');
    setSaving(true);
    await action();
    setSaving(false);
  };

  return (
    <form
      noValidate
      className="mt-4 max-w-xl space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (saving) return;
        const digits = normalisePhone(phone);
        if (!name.trim()) setProblem('Enter the customer’s name.');
        else if (!digits) setProblem('Enter a 10-digit phone number.');
        else void save(() => onSubmit(name.trim(), digits));
      }}
    >
      <div className={`grid grid-cols-1 gap-4 ${stacked ? '' : 'sm:grid-cols-2'}`}>
        <label className="block text-sm font-medium text-slate-700">
          Customer name
          <input
            type="text"
            autoFocus={!isHandheld()}
            autoComplete="off"
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={INPUT_CLASS}
          />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Phone number
          <input
            type="tel"
            inputMode="tel"
            autoComplete="off"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className={INPUT_CLASS}
          />
        </label>
      </div>
      {problem && (
        <p role="alert" className="text-sm text-red-700">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={saving}
          className="rounded-md bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
        >
          {submitLabel}
        </button>
        {onSkip && (
          <button
            type="button"
            disabled={saving}
            onClick={() => void save(onSkip)}
            className="rounded-md border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            Skip customer details
          </button>
        )}
      </div>
    </form>
  );
};
