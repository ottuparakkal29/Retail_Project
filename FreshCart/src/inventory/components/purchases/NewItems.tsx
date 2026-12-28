import React, { useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';

import { HsnCode, Product, ProductVariant } from '../../types/inventory';
import { findByBarcode } from '../../utils/barcode';
import { formatRupees } from '../../utils/format';
import { HsnPicker } from '../HsnPicker';
import { ItemPicker } from '../ItemPicker';
import { NewItem } from './draft';

interface NewItemsProps {
  items: NewItem[];
  products: Product[];
  variants: ProductVariant[];
  hsnCodes: HsnCode[];
  saving: boolean;
  onChange: (item: NewItem, values: Partial<NewItem>) => void;
  /** The shop has this item already, under its own name or barcode. */
  onUseOwn: (item: NewItem, variant: ProductVariant) => void;
}

/** Items of a scanned bill that the shop does not have. Saving the purchase creates them. */
export const NewItems: React.FC<NewItemsProps> = ({ items, ...props }) => (
  <section aria-label="New items" className="border-t border-slate-200 bg-amber-50/50">
    <p className="flex items-start gap-2 px-3.5 pt-3 text-[13px] text-slate-700">
      <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
      <span>
        <span className="font-semibold text-slate-900">{items.length} new for your shop.</span> Type
        your selling price. Save creates {items.length === 1 ? 'it' : 'them'} for you.
      </span>
    </p>
    <ul className="divide-y divide-amber-200/70">
      {items.map((item) => (
        <Row key={item.barcode} item={item} {...props} />
      ))}
    </ul>
  </section>
);

const Row: React.FC<Omit<NewItemsProps, 'items'> & { item: NewItem }> = ({
  item,
  products,
  variants,
  hsnCodes,
  saving,
  onChange,
  onUseOwn,
}) => {
  const [choosing, setChoosing] = useState(false);
  const [problem, setProblem] = useState('');
  // The list had no code for it, so one is chosen here.
  const [needsHsn] = useState(() => !hsnCodes.some((code) => code.hsn_code === item.hsnCode));
  const pickerRef = useRef<HTMLInputElement>(null);
  const selling = Number(item.sellingPrice);
  const name = `${item.name} ${item.label}`;
  return (
    <li className="space-y-2 px-3.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-44">
          <p className="break-words text-[13px] font-semibold text-slate-900">
            {item.name} <span className="font-normal text-slate-500">{item.label}</span>
          </p>
          <p className="text-[11px] tabular-nums text-slate-600">
            {item.quantity} × {formatRupees(item.price)}
            {item.gstRate !== null && ` · ${item.gstRate}% GST`}
            {item.hsnCode && ` · HSN ${item.hsnCode}`}
          </p>
          <p
            className={`text-[11px] tabular-nums ${selling > 0 && selling <= item.price ? 'font-medium text-red-700' : 'text-slate-500'}`}
          >
            {selling > 0
              ? selling <= item.price
                ? `No profit: you pay ${formatRupees(item.price)}`
                : `You pay ${formatRupees(item.price)}, you sell at ${formatRupees(selling)}`
              : 'With GST, what your customer pays'}
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
          Selling price
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            aria-label={`Selling price of ${name}`}
            disabled={saving}
            value={item.sellingPrice}
            placeholder="₹ price"
            onChange={(e) =>
              /^\d{0,6}(\.\d{0,2})?$/.test(e.target.value) &&
              onChange(item, { sellingPrice: e.target.value })
            }
            className="h-9 w-24 rounded-md border border-slate-300 bg-white px-2 text-right text-sm tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/15"
          />
        </label>
      </div>
      {needsHsn && (
        <div>
          <label
            htmlFor={`new-hsn-${item.barcode}`}
            className="mb-1 block text-xs font-medium text-slate-700"
          >
            The bill has no GST for it. Choose its HSN code and GST.
          </label>
          <HsnPicker
            id={`new-hsn-${item.barcode}`}
            codes={hsnCodes}
            value={item.hsnCode}
            onChange={(hsnCode) =>
              onChange(item, {
                hsnCode,
                gstRate: hsnCodes.find((code) => code.hsn_code === hsnCode)?.gst_rate ?? null,
              })
            }
            inline
          />
        </div>
      )}
      <button
        type="button"
        disabled={saving}
        aria-expanded={choosing}
        onClick={() => setChoosing(!choosing)}
        className="text-[11px] font-semibold text-[#15803D] underline underline-offset-2"
      >
        {choosing ? 'No, it is new' : 'I already have this item'}
      </button>
      {choosing && (
        <>
          <ItemPicker
            products={products}
            variants={variants}
            inBill={() => 0}
            inputRef={pickerRef}
            onPick={(variant) => onUseOwn(item, variant)}
            onEnterCode={(code) => {
              const variant = findByBarcode(variants, code);
              if (variant) onUseOwn(item, variant);
              else setProblem(`${code} is not in your shop.`);
            }}
          />
          {problem && (
            <p role="alert" className="text-[11px] text-red-700">
              {problem}
            </p>
          )}
        </>
      )}
    </li>
  );
};
