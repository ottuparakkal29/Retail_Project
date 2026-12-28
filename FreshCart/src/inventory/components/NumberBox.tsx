import React, { useState } from 'react';

/** Saves when the cursor leaves or Enter is pressed. Goes back to the old number if not saved. */
export const NumberBox: React.FC<{
  label: string;
  value: number;
  disabled: boolean;
  isWhole?: boolean;
  onSave: (value: number) => Promise<boolean>;
  className: string;
}> = ({ label, value, disabled, isWhole = false, onSave, className }) => {
  // Only counts while the saved number is still the one it was typed over.
  const [draft, setDraft] = useState<{ text: string; over: number } | null>(null);
  const typed = draft?.over === value ? draft : null;
  // Forgotten then, or it would come back when the saved number returns to the old one.
  if (draft && !typed) setDraft(null);

  const save = async () => {
    if (!typed) return;
    const next = typed.text === '' ? (isWhole ? value : 0) : Number(typed.text);
    if (Number.isNaN(next) || next === value || !(await onSave(next))) setDraft(null);
  };

  return (
    <input
      type="text"
      inputMode={isWhole ? 'numeric' : 'decimal'}
      autoComplete="off"
      aria-label={label}
      disabled={disabled}
      value={typed?.text ?? value}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const text = e.target.value;
        if ((isWhole ? /^\d{0,5}$/ : /^\d{0,7}(\.\d{0,2})?$/).test(text))
          setDraft({ text, over: value });
      }}
      onBlur={() => void save()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
      className={`${className} h-8 bg-white px-1 text-center text-xs tabular-nums text-slate-900 focus:bg-[#F0FDF4] focus:outline-none`}
    />
  );
};
