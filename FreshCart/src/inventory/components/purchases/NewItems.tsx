import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, Trash2 } from 'lucide-react';

import { loadCategories } from '../../api';
import { BASE_UNITS, BaseUnit, HsnCode, Product, ProductVariant } from '../../types/inventory';
import { findByBarcode } from '../../utils/barcode';
import { formatRupees } from '../../utils/format';
import { lineAmounts, netPrice } from '../../utils/purchase';
import { HsnPicker } from '../HsnPicker';
import { ItemPicker } from '../ItemPicker';
import { count } from '../team/styles';
import { NewItem } from './draft';
import { CartonChoice, InsideField } from './CartonChoice';
import { ExpiryField } from './ExpiryField';
import { PriceStrip } from './PriceStrip';
import { MAX_NAME, sizeLabel, stockItem } from './scannedBill';

interface NewItemsProps {
  items: NewItem[];
  products: Product[];
  variants: ProductVariant[];
  hsnCodes: HsnCode[];
  shopId: string;
  pricesWithGst: boolean;
  saving: boolean;
  onChange: (item: NewItem, values: Partial<NewItem>) => void;
  onRemove: (item: NewItem) => void;
  /** The shop has this item already, under its own name or barcode. */
  onUseOwn: (item: NewItem, variant: ProductVariant) => void;
}

const FIELD = 'block min-w-0 text-xs font-medium text-slate-700';
const BOX =
  'mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm font-normal text-slate-900 placeholder:text-slate-400 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/15';

/** Bought items that the shop does not have. Saving the purchase creates them. */
export const NewItems: React.FC<NewItemsProps> = ({ items, ...props }) => (
  <section aria-label="New items" className="border-t border-slate-200 bg-amber-50/50">
    <p className="flex items-start gap-2 px-3.5 pt-3 text-[13px] text-slate-700">
      <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
      <span>
        <span className="font-semibold text-slate-900">{items.length} new for your shop.</span>{' '}
        {items.some((item) => item.typed)
          ? 'Fill in the details.'
          : items.some((item) => !item.isLoose)
            ? 'Type your selling price.'
            : ''}{' '}
        Save creates {items.length === 1 ? 'it' : 'them'} for you.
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
  shopId,
  pricesWithGst,
  saving,
  onChange,
  onRemove,
  onUseOwn,
}) => {
  const [choosing, setChoosing] = useState(false);
  const setSelling = (sellingPrice: string) => onChange(item, { sellingPrice });
  const [problem, setProblem] = useState('');
  // The bill had no code for it, so one is chosen here.
  const [needsHsn] = useState(() => !hsnCodes.some((code) => code.hsn_code === item.hsnCode));
  const pickerRef = useRef<HTMLInputElement>(null);
  const selling = item.isLoose ? 0 : Number(item.sellingPrice);
  const { typed } = item;
  const name = `${item.name || 'the new item'} ${item.label}`;
  const stock = stockItem(item);
  const isCarton = item.packQuantity > 1;
  const inSingles = isCarton && !!item.asSingles;
  const amounts =
    item.quantity > 0 || !item.isTotal
      ? lineAmounts(
          item.price,
          item.discount ?? 0,
          stock.quantity || stock.priceFor,
          item.gstRate,
          pricesWithGst,
          stock.priceFor
        )
      : null;
  // The shop has the carton as its own item already.
  const box = item.boxId ? variants.find((variant) => variant.id === item.boxId) : undefined;
  return (
    <li className="space-y-2 px-3.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-44">
          <p className="break-words text-[13px] font-semibold text-slate-900">
            {item.name || 'New item'}{' '}
            <span className="font-normal text-slate-500">{stock.label}</span>
          </p>
          <p className="break-all text-[11px] tabular-nums text-slate-600">
            {typed
              ? `Barcode ${item.barcode}`
              : `${item.quantity} × ${formatRupees(item.price)}${
                  item.discount
                    ? ` - ${formatRupees(item.discount)} discount = ${formatRupees(netPrice(item.price, item.discount))}`
                    : ''
                }${
                  item.gstRate === null ? '' : ` · ${item.gstRate}% GST`
                }${item.hsnCode ? ` · HSN ${item.hsnCode}` : ''}`}
          </p>
          <p className="text-[11px] text-slate-500">
            {item.isLoose
              ? 'You set the selling price later, in Repacking'
              : 'Selling price: with GST, what your customer pays'}
          </p>
        </div>
        {!item.isLoose && (
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            {isCarton
              ? inSingles
                ? 'Selling price of 1 pack'
                : 'Selling price of a carton'
              : 'Selling price'}
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              aria-label={`Selling price of ${name}`}
              disabled={saving}
              value={item.sellingPrice}
              placeholder="₹ price"
              onChange={(e) =>
                /^\d{0,6}(\.\d{0,2})?$/.test(e.target.value) && setSelling(e.target.value)
              }
              className="h-9 w-24 rounded-md border border-slate-300 bg-white px-2 text-right text-sm tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/15"
            />
          </label>
        )}
        <button
          type="button"
          disabled={saving}
          onClick={() => onRemove(item)}
          aria-label={`Remove ${name}`}
          className="flex h-8 w-7 items-center justify-center rounded text-slate-500 hover:bg-red-50 hover:text-red-700"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
      {typed && (
        <TypedFields
          item={item}
          typed={typed}
          name={name}
          products={products}
          shopId={shopId}
          pricesWithGst={pricesWithGst}
          saving={saving}
          onChange={onChange}
        />
      )}
      {(isCarton || typed?.inside !== undefined) && (
        <CartonChoice
          label="Put in stock as"
          name={name}
          options={['Carton', isCarton ? `${item.packQuantity} single packs` : 'Single packs']}
          chosen={item.asSingles ? 1 : 0}
          disabled={saving}
          onChange={(index) =>
            box && index === 0
              ? onUseOwn({ ...item, asSingles: false }, box)
              : onChange(item, { asSingles: index === 1 })
          }
        />
      )}
      {item.isTotal && !amounts && (
        <p className="text-[11px] font-medium text-[#15803D]">
          Type the kg and what you paid for all of it. The price of 1 kg is worked out for you.
        </p>
      )}
      {amounts && (
        <PriceStrip
          amounts={amounts}
          packsInOne={stock.packQuantity}
          inside={item.packQuantity}
          isLoose={!!item.isLoose}
          selling={selling}
          gstRate={item.gstRate}
          onSuggest={setSelling}
        />
      )}
      {inSingles && item.quantity > 0 && (
        <p className="text-[11px] font-medium tabular-nums text-[#15803D]">
          {count(item.quantity, 'carton')} of {item.packQuantity}:{' '}
          {stock.quantity.toLocaleString('en-IN')} single packs go into your stock.
        </p>
      )}
      {inSingles && item.singleBarcode !== undefined && (
        <label className={`${FIELD} max-w-xs`}>
          Barcode on one pack
          <input
            type="text"
            autoComplete="off"
            maxLength={36}
            aria-label={`Barcode on one pack of ${name}`}
            disabled={saving}
            value={item.singleBarcode}
            onFocus={(e) => e.target.select()}
            onChange={(e) => onChange(item, { singleBarcode: e.target.value })}
            className={`${BOX} font-mono tabular-nums`}
          />
          <span className="mt-1 block text-[11px] font-normal text-slate-600">
            Does the pack have its own barcode? Scan it here. If not, keep this new one.
          </span>
        </label>
      )}
      <ExpiryField
        name={name}
        value={item.expiresOn}
        disabled={saving}
        onChange={(expiresOn) => onChange(item, { expiresOn })}
      />
      {needsHsn && (
        <div>
          <label
            htmlFor={`new-hsn-${item.barcode}`}
            className="mb-1 block text-xs font-medium text-slate-700"
          >
            {!typed && 'The bill has no GST for it. '}Choose its HSN code and GST.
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

/** The boxes of an item that was added by hand. */
const TypedFields: React.FC<
  Pick<NewItemsProps, 'products' | 'shopId' | 'pricesWithGst' | 'saving' | 'onChange'> & {
    item: NewItem;
    typed: NonNullable<NewItem['typed']>;
    /** For screen readers, as every new item has the same boxes. */
    name: string;
  }
> = ({ item, typed, name, products, shopId, pricesWithGst, saving, onChange }) => {
  const [saved, setSaved] = useState<string[]>([]);
  useEffect(() => {
    let cancelled = false;
    loadCategories(shopId).then(
      (names) => {
        if (!cancelled) setSaved(names);
      },
      () => {
        // The categories of the shop's products are still there.
      }
    );
    return () => {
      cancelled = true;
    };
  }, [shopId]);
  const categories = useMemo(
    () =>
      [...new Set(['General', item.category, ...products.map((p) => p.category), ...saved])].sort(),
    [item.category, products, saved]
  );
  const inCartons = typed.inside !== undefined;
  const setSize = (size: string, weightUnit: BaseUnit) =>
    onChange(item, {
      typed: { ...typed, size },
      weightValue: Number(size),
      weightUnit,
      label: sizeLabel(size, weightUnit),
    });

  /** Loose goods are counted in kg, so their size is always 1 kg. */
  const setLoose = (isLoose: boolean) =>
    onChange(item, {
      isLoose,
      // A sack is mostly paid for as a whole.
      isTotal: isLoose,
      typed: {
        ...typed,
        size: '1',
        quantity: String(Math.floor(item.quantity) || ''),
        inside: undefined,
      },
      weightValue: 1,
      weightUnit: isLoose ? 'kg' : 'unit',
      label: isLoose ? 'Loose, 1 kg' : sizeLabel('1', 'unit'),
      packQuantity: 1,
      asSingles: false,
      quantity: Math.floor(item.quantity),
    });

  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-2 md:grid-cols-4">
      <label className="col-span-2 flex items-center gap-2 text-xs font-medium text-slate-700 md:col-span-4">
        <input
          type="checkbox"
          aria-label={`${name} is loose`}
          disabled={saving}
          checked={!!item.isLoose}
          onChange={(e) => setLoose(e.target.checked)}
          className="h-4 w-4 accent-[#15803D]"
        />
        Loose in bulk, counted in kg (like a 50 kg sack)
      </label>
      {item.isLoose && (
        <div className="col-span-2 md:col-span-4">
          <CartonChoice
            label="Price is for"
            name={name}
            options={['1 kg', 'All kg']}
            chosen={item.isTotal ? 1 : 0}
            disabled={saving}
            onChange={(index) => onChange(item, { isTotal: index === 1 })}
          />
        </div>
      )}
      {!item.isLoose && (
        <div className="col-span-2 flex min-h-8 flex-wrap items-center gap-x-4 gap-y-2 text-xs font-medium text-slate-700 md:col-span-4">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              aria-label={`${name} was bought in cartons`}
              disabled={saving || !!item.boxId}
              checked={inCartons}
              onChange={(e) =>
                onChange(item, {
                  typed: { ...typed, inside: e.target.checked ? '' : undefined },
                  packQuantity: 1,
                  asSingles: e.target.checked,
                })
              }
              className="h-4 w-4 accent-[#15803D]"
            />
            I bought it in cartons
          </label>
          {inCartons && (
            <InsideField
              name={name}
              value={typed.inside ?? ''}
              disabled={saving || !!item.boxId}
              onChange={(inside) =>
                onChange(item, {
                  typed: { ...typed, inside },
                  packQuantity: Math.max(Number(inside), 1),
                })
              }
            />
          )}
        </div>
      )}
      <label className={`${FIELD} col-span-2`}>
        Item name
        <input
          type="text"
          autoComplete="off"
          maxLength={MAX_NAME}
          aria-label={`Name of the item with barcode ${item.barcode}`}
          disabled={saving}
          value={item.name}
          placeholder="e.g. Toor Dal"
          onChange={(e) => onChange(item, { name: e.target.value })}
          className={BOX}
        />
      </label>
      <div className={FIELD}>
        Size
        <div className="grid grid-cols-[minmax(0,1fr)_4.25rem] gap-1.5">
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            aria-label={`Size of ${name}`}
            disabled={saving || item.isLoose}
            value={typed.size}
            onChange={(e) =>
              /^\d{0,5}(\.\d{0,3})?$/.test(e.target.value) &&
              setSize(e.target.value, item.weightUnit)
            }
            className={`${BOX} text-right tabular-nums`}
          />
          <select
            aria-label={`Unit of ${name}`}
            disabled={saving || item.isLoose}
            value={item.weightUnit}
            onChange={(e) => setSize(typed.size, e.target.value as BaseUnit)}
            className={BOX}
          >
            {BASE_UNITS.map(({ value }) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </div>
      </div>
      <label className={FIELD}>
        Category
        <select
          aria-label={`Category of ${name}`}
          disabled={saving}
          value={item.category}
          onChange={(e) => onChange(item, { category: e.target.value })}
          className={BOX}
        >
          {categories.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>
      </label>
      <label className={FIELD}>
        {item.isLoose ? 'Quantity in kg' : inCartons ? 'Cartons' : 'Quantity'}
        <input
          type="text"
          inputMode={item.isLoose ? 'decimal' : 'numeric'}
          autoComplete="off"
          aria-label={`Quantity of ${name}`}
          disabled={saving}
          value={typed.quantity}
          onFocus={(e) => e.target.select()}
          onChange={(e) =>
            (item.isLoose ? /^\d{0,5}(\.\d{0,3})?$/ : /^\d{0,5}$/).test(e.target.value) &&
            onChange(item, {
              typed: { ...typed, quantity: e.target.value },
              quantity: Number(e.target.value),
            })
          }
          className={`${BOX} text-right tabular-nums`}
        />
      </label>
      <label className={FIELD}>
        {item.isTotal
          ? 'Price for all kg'
          : item.isLoose
            ? 'Price of 1 kg'
            : inCartons
              ? 'Price of a carton'
              : 'Price of one'}
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-label={`Price you pay for one ${name}`}
          disabled={saving}
          value={typed.price}
          placeholder={pricesWithGst ? '₹ with GST' : '₹ before GST'}
          onChange={(e) =>
            /^\d{0,6}(\.\d{0,2})?$/.test(e.target.value) &&
            onChange(item, {
              typed: { ...typed, price: e.target.value },
              price: Number(e.target.value),
            })
          }
          className={`${BOX} text-right tabular-nums`}
        />
      </label>
      <label className={FIELD}>
        Discount on it
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-label={`Discount on the price of ${name}`}
          disabled={saving}
          value={typed.discount ?? ''}
          placeholder="₹ 0"
          onChange={(e) =>
            /^\d{0,6}(\.\d{0,2})?$/.test(e.target.value) &&
            onChange(item, {
              typed: { ...typed, discount: e.target.value },
              discount: Number(e.target.value),
            })
          }
          className={`${BOX} text-right tabular-nums`}
        />
      </label>
      <p className={FIELD}>
        You really pay
        <output className="mt-1 flex h-9 items-center justify-end px-2 text-sm font-semibold tabular-nums text-slate-900">
          {netPrice(item.price, item.discount) > 0
            ? formatRupees(netPrice(item.price, item.discount))
            : '–'}
        </output>
      </p>
    </div>
  );
};
