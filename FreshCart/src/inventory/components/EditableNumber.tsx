import React, { useRef, useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';

interface EditableNumberProps {
  value: number;
  /** The value as shown when it is not being edited. */
  display: string;
  /** What is being edited, for example "price for 500g Pack". */
  label: string;
  prefix?: string;
  decimals: number;
  min: number;
  max: number;
  /** Resolves to true when saved. */
  onSave: (value: number) => Promise<boolean>;
}

// A number that turns into a small input when clicked. Enter or the tick saves; Escape or the
// cross cancels. Leaving the input does not save, so a stray click cannot change stock or price.
export const EditableNumber: React.FC<EditableNumberProps> = ({
  value,
  display,
  label,
  prefix,
  decimals,
  min,
  max,
  onSave,
}) => {
  // null while not editing.
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a second save in the same moment; a ref does not.
  const savingRef = useRef(false);

  const close = () => {
    setDraft(null);
    setProblem('');
  };

  if (draft === null) {
    return (
      <button
        type="button"
        onClick={() => setDraft(String(value))}
        aria-label={`Edit ${label}, now ${display}`}
        title={`Edit ${label}`}
        className="group inline-flex min-w-10 items-center justify-center gap-1.5 rounded px-1.5 py-1 font-mono text-sm font-semibold tabular-nums text-slate-900 transition-colors hover:bg-slate-200/70"
      >
        {display}
        <Pencil
          className="h-3 w-3 text-slate-500 group-hover:text-emerald-700"
          aria-hidden="true"
        />
      </button>
    );
  }

  const save = async () => {
    if (savingRef.current) return;
    const text = draft.trim().replace(/,/g, '');
    const next = Number(text);
    if (!/^\d+(\.\d+)?$/.test(text) || next < min || next > max) {
      setProblem(`Enter ${min} to ${max.toLocaleString('en-IN')}`);
      return;
    }
    if ((text.split('.')[1]?.length ?? 0) > decimals) {
      setProblem(`Use up to ${decimals} decimals`);
      return;
    }
    if (next === value) {
      close();
      return;
    }
    savingRef.current = true;
    setSaving(true);
    const saved = await onSave(next);
    savingRef.current = false;
    setSaving(false);
    if (saved) close();
  };

  return (
    <form
      noValidate
      className="inline-block text-left"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="inline-flex items-center gap-1">
        {prefix && <span className="font-mono text-sm text-slate-600">{prefix}</span>}
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          autoFocus
          value={draft}
          readOnly={saving}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setDraft(e.target.value);
            setProblem('');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !saving) close();
          }}
          aria-label={`New ${label}`}
          aria-invalid={!!problem}
          className="h-7 w-20 rounded border border-slate-300 bg-white px-2 text-right font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
        />
        <button
          type="submit"
          disabled={saving}
          aria-label={`Save ${label}`}
          title="Save"
          className="flex h-7 w-7 items-center justify-center rounded bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          <Check className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={close}
          aria-label={`Cancel editing ${label}`}
          title="Cancel"
          className="flex h-7 w-7 items-center justify-center rounded text-slate-600 hover:bg-slate-200/70 disabled:opacity-60"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      {problem && (
        <p role="alert" className="mt-1 text-xs text-red-700">
          {problem}
        </p>
      )}
    </form>
  );
};
