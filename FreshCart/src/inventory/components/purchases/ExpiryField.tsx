import React from 'react';

/** The date on the packs of a bought item. */
export const ExpiryField: React.FC<{
  /** For screen readers, as every item has the same box. */
  name: string;
  value?: string;
  disabled: boolean;
  onChange: (expiresOn: string) => void;
}> = ({ name, value = '', disabled, onChange }) => (
  <label className="mt-1.5 flex w-fit flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-medium text-slate-600">
    <span>
      Expiry date <span className="font-normal text-slate-500">(optional)</span>
    </span>
    <input
      type="date"
      min="2000-01-01"
      max="2100-01-01"
      aria-label={`Expiry date of ${name}`}
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs tabular-nums text-slate-900 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/15"
    />
  </label>
);
