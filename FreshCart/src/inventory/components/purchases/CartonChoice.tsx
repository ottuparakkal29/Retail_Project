import React from 'react';

interface CartonChoiceProps {
  label: string;
  /** What screen readers hear, as every item has the same buttons. */
  name: string;
  options: string[];
  /** The place of the chosen one in the options. */
  chosen: number;
  disabled: boolean;
  onChange: (index: number) => void;
  /** Goes beside the buttons. */
  children?: React.ReactNode;
}

/** Small buttons about how an item was bought, or how it goes into stock. */
export const CartonChoice: React.FC<CartonChoiceProps> = ({
  label,
  name,
  options,
  chosen,
  disabled,
  onChange,
  children,
}) => (
  <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[11px] font-medium text-slate-700">
    <span>{label}</span>
    <span
      role="group"
      aria-label={`${label} (${name})`}
      className="inline-flex rounded-md bg-slate-100 p-0.5"
    >
      {options.map((option, index) => {
        const isChosen = index === chosen;
        return (
          <button
            key={option}
            type="button"
            aria-pressed={isChosen}
            disabled={disabled}
            onClick={() => !isChosen && onChange(index)}
            className={`whitespace-nowrap rounded px-2.5 py-1.5 font-semibold transition-colors ${
              isChosen ? 'bg-white text-[#15803D] shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {option}
          </button>
        );
      })}
    </span>
    {children}
  </div>
);

/** How many packs are in one carton. */
export const InsideField: React.FC<{
  name: string;
  isLoose?: boolean;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}> = ({ name, isLoose, value, disabled, onChange }) => (
  <label className="flex items-center gap-1.5">
    {isLoose ? 'Kg in a sack' : 'Packs in a carton'}
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      aria-label={`${isLoose ? 'Kg in a sack' : 'Packs in a carton'} of ${name}`}
      disabled={disabled}
      value={value}
      placeholder="50"
      onFocus={(e) => e.target.select()}
      onChange={(e) => /^\d{0,5}$/.test(e.target.value) && onChange(e.target.value)}
      className="h-8 w-16 rounded-md border border-slate-300 bg-white px-2 text-right text-xs tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/15"
    />
  </label>
);
