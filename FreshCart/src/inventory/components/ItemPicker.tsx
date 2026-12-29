import React, { useId, useMemo, useRef, useState } from 'react';

import { Product, ProductVariant } from '../types/inventory';
import { formatKg, formatRupees } from '../utils/format';
import { ProductThumbnail } from './ProductThumbnail';

interface ItemPickerProps {
  products: Product[];
  variants: ProductVariant[];
  /** Units of a pack already on the bill. */
  inBill: (variantId: string) => number;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onPick: (variant: ProductVariant) => void;
  /** Enter was pressed on something that matches no item, for example a full barcode. */
  onEnterCode: (code: string) => void;
  /** Already typed when it appears. */
  initialText?: string;
  /** Also offers to add what was typed as a new item, through onEnterCode. */
  canAddNew?: boolean;
}

const LIST_LIMIT = 50;

/** Lower is a better match; null is no match. */
function rank(name: string, codes: string[], query: string): number | null {
  if (name.startsWith(query)) return 0;
  if (name.split(/[^\p{L}\p{M}\p{N}]+/u).some((word) => word.startsWith(query))) return 1;
  return codes.some((code) => code.toLowerCase().startsWith(query)) ? 2 : null;
}

/** Finds an item by the start of its name, SKU or barcode, with the keyboard alone if wanted. */
export const ItemPicker: React.FC<ItemPickerProps> = ({
  products,
  variants,
  inBill,
  inputRef,
  onPick,
  onEnterCode,
  initialText = '',
  canAddNew = false,
}) => {
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const [text, setText] = useState(initialText);
  const [open, setOpen] = useState(initialText !== '');
  const [active, setActive] = useState(0);
  const query = text.trim().toLowerCase();

  const all = useMemo(() => {
    const byId = new Map(products.map((product) => [product.id, product]));
    return variants
      .flatMap((variant) => {
        const product = byId.get(variant.product_id);
        return product ? [{ variant, product }] : [];
      })
      .sort(
        (a, b) =>
          a.product.name.localeCompare(b.product.name) ||
          a.variant.price_rupees - b.variant.price_rupees
      );
  }, [products, variants]);

  const options = useMemo(() => {
    if (!query) return all.slice(0, LIST_LIMIT);
    return all
      .flatMap((option) => {
        const { variant, product } = option;
        const found = rank(product.name.toLowerCase(), [variant.sku, variant.barcode_value], query);
        return found === null ? [] : [{ ...option, found }];
      })
      .sort((a, b) => a.found - b.found)
      .slice(0, LIST_LIMIT);
  }, [all, query]);

  const left = (variant: ProductVariant) => variant.stock_quantity - inBill(variant.id);

  const pick = (variant: ProductVariant) => {
    setText('');
    setActive(0);
    setOpen(false);
    onPick(variant);
  };

  const enter = () => {
    setText('');
    setActive(0);
    setOpen(false);
    onEnterCode(text.trim());
  };

  // "Add as a new item" comes after the shop's own items.
  const offersNew = canAddNew && query !== '';
  const choices = options.length + (offersNew ? 1 : 0);

  const move = (to: number) => {
    if (choices === 0) return;
    const index = (to + choices) % choices;
    setActive(index);
    listRef.current?.children[index]?.scrollIntoView({ block: 'nearest' });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) setOpen(true);
      else move(active + (e.key === 'ArrowDown' ? 1 : -1));
    } else if (e.key === 'Escape') {
      setOpen(false);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (open && options[active]) pick(options[active].variant);
      else if (query) enter();
    }
  };

  return (
    <div className="relative">
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-label="Item name or code"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active < choices ? `${listId}-${active}` : undefined}
        autoComplete="off"
        value={text}
        placeholder="Type item name or code…"
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onClick={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={handleKeyDown}
        className="w-full rounded-md border border-[#15803D] bg-white px-2.5 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
      />
      {open && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label="Items"
          // Keeps the cursor in the box, so the list does not close before the click counts.
          onMouseDown={(e) => e.preventDefault()}
          className="absolute left-0 top-full z-30 mt-1 max-h-64 w-full overflow-y-auto md:min-w-72 rounded-md border border-slate-200 bg-white shadow-lg"
        >
          {options.map(({ variant, product }, index) => (
            <li
              key={variant.id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              onMouseMove={() => index !== active && setActive(index)}
              onClick={() => pick(variant)}
              className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-2 ${
                index === active ? 'bg-[#F0FDF4]' : ''
              }`}
            >
              <ProductThumbnail src={product.image_url} alt="" size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block break-words text-[13px] font-medium text-slate-900">
                  {product.name}
                </span>
                <span className="block text-[11px] leading-4 text-slate-500">
                  {variant.label}
                  {product.hsn_code && ` · HSN ${product.hsn_code}`}
                  {product.gst_rate !== null && ` (${product.gst_rate}%)`}
                  {' · '}
                  <span className={left(variant) > 0 ? 'text-[#15803D]' : 'text-red-700'}>
                    {left(variant) > 0 ? `${variant.is_loose ? formatKg(left(variant)) : left(variant)} in stock` : 'No more in stock'}
                  </span>
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-[13px] font-semibold tabular-nums text-slate-900">
                  {variant.price_rupees > 0 ? formatRupees(variant.price_rupees) : 'No price yet'}
                </span>
                <span className="block font-mono text-[10px] text-slate-500">
                  {variant.barcode_value}
                </span>
              </span>
            </li>
          ))}
          {options.length === 0 && (
            <li className="px-3 py-3 text-[13px] text-slate-600">
              {all.length === 0 ? 'Your shop has no items yet.' : 'No item starts with this.'}
            </li>
          )}
          {offersNew && (
            <li
              id={`${listId}-${options.length}`}
              role="option"
              aria-selected={active === options.length}
              onMouseMove={() => setActive(options.length)}
              onClick={enter}
              className={`sticky bottom-0 cursor-pointer break-words border-t border-slate-200 px-3 py-2.5 text-[13px] font-semibold text-[#15803D] ${
                active === options.length ? 'bg-[#F0FDF4]' : 'bg-white'
              }`}
            >
              + Add “{text.trim()}” as a new item
            </li>
          )}
        </ul>
      )}
    </div>
  );
};
