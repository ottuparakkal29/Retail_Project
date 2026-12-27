import React, { useState } from 'react';
import { Minus, Plus, Trash2 } from 'lucide-react';

import { Product, ProductVariant } from '../types/inventory';
import { BillLine, formatAmount } from '../utils/bill';
import { ItemPicker } from './ItemPicker';

interface BillItemsProps {
  products: Product[];
  variants: ProductVariant[];
  lines: BillLine[];
  disabled: boolean;
  pickerRef: React.RefObject<HTMLInputElement | null>;
  onPick: (variant: ProductVariant) => void;
  onEnterCode: (code: string) => void;
  // Each resolves to true when saved.
  onSetQuantity: (line: BillLine, quantity: number) => Promise<boolean>;
  onSetDiscount: (line: BillLine, discount: number, isPercent: boolean) => Promise<boolean>;
}

/** Columns on a computer. A phone shows each item on three short rows. */
const ROW =
  'grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 px-3.5 md:grid-cols-[1.25rem_minmax(0,1fr)_4.5rem_4.25rem_6rem_6rem_5rem_1.75rem]';
const HEAD = 'text-[11px] font-semibold uppercase tracking-wide text-slate-500';
const STEP =
  'flex h-8 w-7 shrink-0 items-center justify-center text-slate-600 hover:bg-slate-100 disabled:text-slate-300';
const KEY =
  'rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600';

export const BillItems: React.FC<BillItemsProps> = ({
  products,
  variants,
  lines,
  disabled,
  pickerRef,
  onPick,
  onEnterCode,
  onSetQuantity,
  onSetDiscount,
}) => {
  const units = lines.reduce((sum, line) => sum + line.item.quantity, 0);
  return (
    <section aria-label="Billing items" className="rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-slate-900">Billing Items</h2>
          <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] tabular-nums text-slate-700">
            {lines.length} {lines.length === 1 ? 'item' : 'items'} · {units}{' '}
            {units === 1 ? 'unit' : 'units'}
          </span>
        </div>
        <p className="text-[11px] text-slate-500">
          Tip: Type <b className="text-[#15803D]">k</b> in Item Name to see items starting with K
        </p>
      </div>

      <div
        aria-hidden="true"
        className={`${ROW} hidden border-y border-slate-200 bg-slate-50/60 py-2.5 md:grid`}
      >
        <span className={HEAD}>#</span>
        <span className={HEAD}>Item name / code</span>
        <span className={HEAD}>HSN &amp; GST</span>
        <span className={`${HEAD} text-right`}>Rate (₹)</span>
        <span className={`${HEAD} text-center`}>Qty</span>
        <span className={`${HEAD} text-center`}>Disc (₹/%)</span>
        <span className={`${HEAD} text-right`}>Total (₹)</span>
        <span />
      </div>

      <ul
        aria-label="Items on this bill"
        className="divide-y divide-slate-200 border-slate-200 max-md:border-t"
      >
        {lines.map((line, index) => (
          <ItemRow
            key={line.variant.id}
            line={line}
            number={index + 1}
            disabled={disabled}
            onSetQuantity={onSetQuantity}
            onSetDiscount={onSetDiscount}
          />
        ))}
      </ul>

      <div
        className={`${ROW} border-t border-slate-200 bg-[#F0FDF4]/70 py-2 ${lines.length === 0 ? 'border-t-0' : ''}`}
      >
        <span className="text-xs tabular-nums text-slate-500">{lines.length + 1}</span>
        <div className="col-span-2 md:col-span-1">
          <ItemPicker
            products={products}
            variants={variants}
            inBill={(id) => lines.find((line) => line.variant.id === id)?.item.quantity ?? 0}
            inputRef={pickerRef}
            onPick={onPick}
            onEnterCode={onEnterCode}
          />
        </div>
        <span aria-hidden="true" className="hidden text-xs text-slate-400 md:block">
          –
        </span>
        <span aria-hidden="true" className="hidden text-right text-xs text-slate-400 md:block">
          0.00
        </span>
        <span aria-hidden="true" className="hidden text-center text-xs text-slate-400 md:block">
          –
        </span>
        <span aria-hidden="true" className="hidden text-center text-xs text-slate-400 md:block">
          –
        </span>
        <span aria-hidden="true" className="hidden text-right text-xs text-slate-400 md:block">
          ₹0.00
        </span>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-3.5 py-2.5">
        <button
          type="button"
          onClick={() => {
            pickerRef.current?.focus();
            pickerRef.current?.click();
          }}
          className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-slate-300 px-3 py-1.5 text-xs font-medium text-[#15803D] hover:border-[#15803D] hover:bg-[#F0FDF4]"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Item
        </button>
        <p className="hidden items-center gap-1 text-[11px] text-slate-500 md:flex">
          Press <kbd className={KEY}>↑</kbd> <kbd className={KEY}>↓</kbd>{' '}
          <kbd className={KEY}>Enter</kbd> to pick from dropdown
        </p>
      </div>
    </section>
  );
};

const ItemRow: React.FC<
  { line: BillLine; number: number } & Pick<
    BillItemsProps,
    'disabled' | 'onSetQuantity' | 'onSetDiscount'
  >
> = ({ line, number, disabled, onSetQuantity, onSetDiscount }) => {
  const { variant, product, item, total } = line;
  const name = product?.name ?? 'Item';
  const isShort = item.quantity > variant.stock_quantity;
  return (
    <li className={`${ROW} gap-y-2 py-2.5`}>
      <span className="hidden text-xs tabular-nums text-slate-500 md:block">{number}</span>
      <div className="col-span-2 min-w-0 md:col-span-1">
        <p className="break-words text-[13px] font-semibold text-slate-900">{name}</p>
        <p className="break-words text-[11px] text-slate-500">
          {variant.label} · <span className="font-mono">{variant.barcode_value}</span>
        </p>
        {isShort && (
          <p className="text-[11px] font-medium text-red-700">
            Only {variant.stock_quantity} in stock
          </p>
        )}
      </div>
      <p className="col-span-2 text-[11px] leading-4 text-slate-600 max-md:row-start-2 md:col-span-1">
        <span className="font-mono md:block">{product?.hsn_code ?? 'No HSN'}</span>
        <span className="md:hidden"> · </span>
        {product && product.gst_rate !== null ? (
          <span className="font-medium text-[#15803D]">{product.gst_rate}% GST</span>
        ) : (
          <span className="font-medium text-amber-700">No GST rate</span>
        )}
      </p>
      <p className="text-right text-xs tabular-nums text-slate-700 max-md:row-start-2">
        <span className="md:hidden">₹</span>
        {formatAmount(variant.price_rupees)}
      </p>
      <div className="flex w-fit items-center overflow-hidden rounded-md border border-slate-300 bg-white max-md:row-start-3 md:mx-auto">
        <button
          type="button"
          disabled={disabled || item.quantity <= 1}
          onClick={() => void onSetQuantity(line, item.quantity - 1)}
          aria-label={`One less ${name}`}
          className={STEP}
        >
          <Minus className="h-3 w-3" />
        </button>
        <NumberBox
          label={`Quantity of ${name}`}
          value={item.quantity}
          disabled={disabled}
          isWhole
          onSave={(quantity) => onSetQuantity(line, quantity)}
          className="w-9 border-x border-slate-300 font-semibold"
        />
        <button
          type="button"
          disabled={disabled || item.quantity >= variant.stock_quantity}
          onClick={() => void onSetQuantity(line, item.quantity + 1)}
          aria-label={`One more ${name}`}
          className={STEP}
        >
          <Plus className="h-3 w-3" />
        </button>
      </div>
      <div className="flex w-fit items-center overflow-hidden rounded-md border border-slate-300 bg-white max-md:row-start-3 md:mx-auto">
        <NumberBox
          label={`Discount on ${name}`}
          value={item.discount}
          disabled={disabled}
          onSave={(discount) => onSetDiscount(line, discount, item.discountIsPercent)}
          className="w-14"
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => void onSetDiscount(line, item.discount, !item.discountIsPercent)}
          aria-label={`Discount on ${name} is in ${item.discountIsPercent ? 'percent' : 'rupees'}. Change it.`}
          className={`${STEP} border-l border-slate-300 text-xs font-semibold`}
        >
          {item.discountIsPercent ? '%' : '₹'}
        </button>
      </div>
      <p className="text-right text-[13px] font-semibold tabular-nums text-slate-900 max-md:row-start-3">
        ₹{formatAmount(total)}
      </p>
      <button
        type="button"
        disabled={disabled}
        onClick={() => void onSetQuantity(line, 0)}
        aria-label={`Remove ${name}`}
        className="flex h-8 w-7 items-center justify-center justify-self-end rounded text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 max-md:col-start-3 max-md:row-start-1"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </li>
  );
};

/** Saves when the cursor leaves or Enter is pressed. Goes back to the old number if not saved. */
const NumberBox: React.FC<{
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
