import React, { useId, useState } from 'react';
import { Search, X } from 'lucide-react';

import { HsnCode } from '../types/inventory';

const MAX_RESULTS = 30;

/** Codes that match every word typed, as a name or the start of a code. */
function searchHsn(codes: HsnCode[], query: string): HsnCode[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return codes.filter((item) => {
    const description = item.description.toLowerCase();
    return words.every((word) =>
      /^\d+$/.test(word) ? item.hsn_code.startsWith(word) : description.includes(word)
    );
  });
}

interface HsnPickerProps {
  id: string;
  codes: HsnCode[];
  value: string | null;
  onChange: (hsnCode: string | null) => void;
  invalid?: boolean;
  /** Results push the page down instead of floating, for places that would cut them off. */
  inline?: boolean;
}

/** Search the tax list by item name or HSN code. The GST rate comes from the list. */
export const HsnPicker: React.FC<HsnPickerProps> = ({
  id,
  codes,
  value,
  onChange,
  invalid,
  inline,
}) => {
  const listId = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const selected = codes.find((item) => item.hsn_code === value);
  if (selected) {
    return (
      <div className="flex min-h-[38px] items-center gap-2 rounded-md border border-slate-300 bg-white py-1 pl-3 pr-1 text-sm text-slate-900">
        <span className="min-w-0 flex-1">
          <span className="font-mono text-xs text-slate-600">{selected.hsn_code}</span>{' '}
          {selected.description}
        </span>
        <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium tabular-nums text-emerald-800">
          GST {selected.gst_rate}%
          {selected.gst_rate > 0 && ` (${selected.cgst_rate} + ${selected.sgst_rate})`}
        </span>
        <button
          type="button"
          onClick={() => {
            onChange(null);
            setQuery('');
          }}
          aria-label="Change HSN code"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded text-slate-600 hover:bg-slate-100"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  const results = searchHsn(codes, query).slice(0, MAX_RESULTS);
  const choose = (item: HsnCode) => {
    onChange(item.hsn_code);
    setOpen(false);
  };
  const move = (step: number) => {
    const next = Math.min(Math.max(active + step, 0), results.length - 1);
    setActive(next);
    document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: 'nearest' });
  };

  return (
    <div className="relative">
      <Search
        className="pointer-events-none absolute left-3 top-[11px] h-4 w-4 text-slate-400"
        aria-hidden="true"
      />
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
        aria-invalid={invalid}
        autoComplete="off"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
            move(e.key === 'ArrowDown' ? 1 : -1);
          }
          if (e.key === 'Enter') {
            // Enter would otherwise save the whole form.
            e.preventDefault();
            if (open && query && results[active]) choose(results[active]);
          }
          if (e.key === 'Escape') setOpen(false);
        }}
        placeholder="Search, e.g. Biscuits or 1905"
        className={`h-[38px] w-full rounded-md border bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
          invalid
            ? 'border-red-400 focus:border-red-500 focus:ring-red-500/15'
            : 'border-slate-300 focus:border-emerald-600 focus:ring-emerald-600/15'
        }`}
      />
      {open && (
        <div
          className={`mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-slate-200 bg-white py-1 ${
            inline ? '' : 'absolute z-20 shadow-lg shadow-slate-900/10'
          }`}
        >
          <ul id={listId} role="listbox" aria-label="HSN codes">
            {results.map((item, index) => (
              <li
                key={item.hsn_code}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === active}
                // Before blur, which would close the list first.
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(item);
                }}
                className={`flex cursor-pointer items-center gap-3 px-3 py-2 text-sm text-slate-900 hover:bg-slate-100 ${
                  index === active ? 'bg-slate-100' : ''
                }`}
              >
                <span className="w-[68px] shrink-0 font-mono text-xs text-slate-600">
                  {item.hsn_code}
                </span>
                <span className="min-w-0 flex-1">{item.description}</span>
                <span className="shrink-0 text-xs font-medium tabular-nums text-slate-700">
                  {item.gst_rate}%
                </span>
              </li>
            ))}
          </ul>
          {results.length === 0 && (
            <p className="px-3 py-2 text-sm text-slate-600">
              {codes.length === 0
                ? 'The GST list is not in Supabase yet. Run the newest SQL file first.'
                : 'Not in the list. Try another word, or ask FreshCart to add the code.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
