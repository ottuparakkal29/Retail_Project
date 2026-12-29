import React, { useRef, useState } from 'react';
import { Pencil } from 'lucide-react';

import { HsnCode, Product } from '../types/inventory';
import { HsnPicker } from './HsnPicker';

interface TaxInclusiveToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
}

/** On: the price includes GST. Off: GST is added on top of it. */
export const TaxInclusiveToggle: React.FC<TaxInclusiveToggleProps> = ({ checked, onChange }) => (
  <label className="inline-flex h-[38px] cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-800">
    <input
      type="checkbox"
      role="switch"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="peer sr-only"
    />
    <span
      aria-hidden="true"
      className="relative h-6 w-10 shrink-0 rounded-full bg-slate-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-emerald-600 peer-checked:after:translate-x-4 peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-600/40"
    />
    MRP includes GST
  </label>
);

interface ProductGstProps {
  product: Product;
  hsnCodes: HsnCode[];
  /** Resolves to true when saved. */
  onSave: (productId: string, hsnCode: string, isTaxInclusive: boolean) => Promise<boolean>;
  /** Shown after the GST while it is not being edited. */
  children?: React.ReactNode;
}

/** Shows a product's GST in the inventory table and lets the shop change it. */
export const ProductGst: React.FC<ProductGstProps> = ({ product, hsnCodes, onSave, children }) => {
  // null while not editing.
  const [draft, setDraft] = useState<{ hsn: string | null; inclusive: boolean } | null>(null);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a second save in the same moment; a ref does not.
  const savingRef = useRef(false);

  if (!draft) {
    const isSet = product.gst_rate !== null;
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 pl-5 pr-5 text-sm text-slate-700 sm:pl-14">
        <span className={isSet ? '' : 'font-medium text-amber-700'}>
          {isSet
            ? `GST ${product.gst_rate}% ${product.is_tax_inclusive ? 'included in price' : 'added on top of price'}`
            : 'GST not set'}
        </span>
        {product.hsn_code && <span>HSN {product.hsn_code}</span>}
        <button
          type="button"
          onClick={() => {
            setProblem('');
            setDraft({ hsn: product.hsn_code, inclusive: product.is_tax_inclusive });
          }}
          aria-label={`${isSet ? 'Edit' : 'Set'} GST for ${product.name}`}
          className="inline-flex items-center gap-1.5 py-1 font-medium text-emerald-700 hover:text-emerald-900"
        >
          <Pencil className="h-3 w-3" aria-hidden="true" />
          {isSet ? 'Edit GST' : 'Set GST'}
        </button>
        {children}
      </div>
    );
  }

  const save = async () => {
    if (savingRef.current) return;
    if (!draft.hsn) return setProblem('Choose an HSN code from the list.');
    savingRef.current = true;
    setSaving(true);
    const saved = await onSave(product.id, draft.hsn, draft.inclusive);
    savingRef.current = false;
    setSaving(false);
    if (saved) setDraft(null);
  };

  const pickerId = `product-${product.id}-hsn`;
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="py-3 pl-5 pr-5 sm:pl-14"
    >
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <div className="w-full max-w-md">
          <label htmlFor={pickerId} className="mb-1 block text-xs font-medium text-slate-700">
            HSN code and GST
          </label>
          <HsnPicker
            id={pickerId}
            codes={hsnCodes}
            value={draft.hsn}
            onChange={(hsn) => {
              setDraft({ ...draft, hsn });
              setProblem('');
            }}
            invalid={!!problem}
            inline
          />
        </div>
        {/* Lines up with the input, below its label. */}
        <div className="sm:mt-5">
          <TaxInclusiveToggle
            checked={draft.inclusive}
            onChange={(inclusive) => setDraft({ ...draft, inclusive })}
          />
        </div>
        <div className="flex gap-1 sm:mt-5">
          <button
            type="submit"
            disabled={saving}
            className="h-[38px] rounded-md bg-emerald-700 px-4 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save GST'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => setDraft(null)}
            className="h-[38px] rounded-md px-3 text-sm font-medium text-slate-700 hover:bg-slate-200/70 disabled:opacity-60"
          >
            Cancel
          </button>
        </div>
      </div>
      {draft.inclusive !== product.is_tax_inclusive && (
        <p className="mt-1.5 text-xs text-slate-700">
          {draft.inclusive
            ? 'The price you typed will include GST, so customers pay less than now.'
            : 'GST will be added to your price, so customers pay more than now.'}
        </p>
      )}
      {problem && (
        <p role="alert" className="mt-1.5 text-xs text-red-700">
          {problem}
        </p>
      )}
    </form>
  );
};
