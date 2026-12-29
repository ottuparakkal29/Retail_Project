import React, { useRef, useState } from 'react';
import { PackagePlus, X } from 'lucide-react';

import { Product, ProductVariant, StockMutationResult, TransactionReason } from '../types/inventory';
import { findByBarcode, findByCarton } from '../utils/barcode';
import { formatRupees } from '../utils/format';
import { playScanBeep } from '../utils/sound';
import { BarcodeScanInput } from './BarcodeScanInput';
import { ProductThumbnail } from './ProductThumbnail';

interface ScanToAddStockProps {
  products: Product[];
  variants: ProductVariant[];
  onAddStock: (
    variantId: string,
    delta: number,
    reason: TransactionReason
  ) => Promise<StockMutationResult>;
  /** Opens one box from stock. Resolves to true when saved. */
  onOpenCarton: (cartonId: string, unitId: string) => Promise<boolean>;
  /** Called with a barcode no item uses yet, so the new-product form can take it. */
  onUnknownBarcode: (barcode: string) => void;
}

const INPUT_CLASS =
  'rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15';

// Scan an item's barcode, type how many units arrived, press Enter, scan the next one.
export const ScanToAddStock: React.FC<ScanToAddStockProps> = ({
  products,
  variants,
  onAddStock,
  onOpenCarton,
  onUnknownBarcode,
}) => {
  const [variantId, setVariantId] = useState<string | null>(null);
  const [units, setUnits] = useState('');
  // The single pack a scanned box is opened into, when the shop picked another than the first.
  const [chosenUnitId, setChosenUnitId] = useState('');
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a second submit in the same moment; a ref does not.
  const savingRef = useRef(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  const variant = variants.find((v) => v.id === variantId);
  const product = products.find((p) => p.id === variant?.product_id);
  const isBox = !!variant && variant.pack_quantity > 1;
  const singles = isBox
    ? variants.filter((v) => v.product_id === variant.product_id && v.pack_quantity === 1)
    : [];
  const single = singles.find((v) => v.id === chosenUnitId) ?? singles[0];

  const handleScan = (scanned: string) => {
    setMessage(null);
    const carton = findByCarton(variants, scanned);
    const match = findByBarcode(variants, scanned) ?? carton;
    if (match) {
      playScanBeep('success');
      // A whole carton arrived: everything inside is counted.
      setUnits(
        match === carton ? String(carton.carton_quantity) : match.pack_quantity > 1 ? '1' : ''
      );
      setChosenUnitId('');
      setVariantId(match.id);
      return;
    }
    playScanBeep('warning');
    setVariantId(null);
    setMessage({
      ok: false,
      text: `${scanned} is a new barcode. It is filled in below: add the product details once and save.`,
    });
    onUnknownBarcode(scanned);
    return 'stop' as const;
  };

  const finish = (text: string) => {
    setMessage({ ok: true, text });
    setVariantId(null);
    codeRef.current?.focus();
  };

  /** Adds what was typed. Boxes go in as single units when `unpack` is true. */
  const add = async (unpack: boolean) => {
    if (!variant || savingRef.current) return;
    const target = unpack && single ? single : variant;
    const quantity = Number(units);
    // The upper limit catches a barcode scanned into the units box by mistake.
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 100000) {
      setMessage({ ok: false, text: `Enter the number of ${isBox ? 'boxes' : 'units'} as a whole number, 1 to 100000.` });
      return;
    }
    savingRef.current = true;
    setSaving(true);
    const added = target === variant ? quantity : quantity * variant.pack_quantity;
    const result = await onAddStock(target.id, added, 'RESTOCK');
    savingRef.current = false;
    setSaving(false);
    if (!result.ok || !result.variant) {
      setMessage({ ok: false, text: result.message ?? 'Stock was not added. Please try again.' });
      return;
    }
    finish(
      `Added ${added} to ${product?.name ?? 'item'} (${result.variant.label}). Now ${result.variant.stock_quantity} in stock.`
    );
  };

  const openFromStock = async () => {
    if (!variant || !single || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    const opened = await onOpenCarton(variant.id, single.id);
    savingRef.current = false;
    setSaving(false);
    if (opened) finish(`Opened 1 ${variant.label}: ${variant.pack_quantity} added to ${single.label}.`);
  };

  const boxUnits = isBox && Number(units) > 0 ? Number(units) * variant.pack_quantity : 0;

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-6">
      <h2 className="text-base font-semibold text-slate-900">Scan to Add Stock</h2>
      <p className="mt-1 text-sm text-slate-600">
        Choose how to scan, then enter how many units are available to add.
      </p>

      {/* The camera is off while units are typed and opens again for the next item. */}
      <BarcodeScanInput
        onScan={handleScan}
        onMethodChange={() => {
          setVariantId(null);
          setMessage(null);
        }}
        cameraPaused={Boolean(variant)}
        inputRef={codeRef}
      />

      {variant && (
        <form
          key={variant.id}
          onSubmit={(e) => {
            e.preventDefault();
            void add(isBox);
          }}
          noValidate
          className="mt-4 flex flex-wrap items-center gap-4 rounded-md border border-emerald-200 bg-[#F0FDF4] p-4"
        >
          <ProductThumbnail src={product?.image_url} alt={product?.name ?? ''} size="md" />
          <div className="min-w-0 flex-1 basis-48">
            <p className="text-sm font-semibold text-slate-900">{product?.name}</p>
            <p className="text-xs text-slate-600">
              {variant.label} ·{' '}
              {variant.price_rupees > 0 ? formatRupees(variant.price_rupees) : 'No price yet'} ·{' '}
              {variant.stock_quantity} in
              stock now
              {isBox && ` · ${variant.pack_quantity} units inside`}
            </p>
          </div>
          {singles.length > 1 && (
            <select
              value={single?.id}
              onChange={(e) => setChosenUnitId(e.target.value)}
              aria-label="Unpack into"
              className={INPUT_CLASS}
            >
              {singles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          )}
          <input
            type="number"
            inputMode="numeric"
            min={1}
            autoFocus
            value={units}
            onChange={(e) => setUnits(e.target.value)}
            placeholder={isBox ? 'Boxes' : 'Units'}
            aria-label={isBox ? 'Boxes to add' : 'Units to add'}
            className={`${INPUT_CLASS} w-28`}
          />
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            <PackagePlus className="h-4 w-4" />
            {saving
              ? 'Adding…'
              : single
                ? `Unpack into Single Units (+${boxUnits})`
                : isBox
                  ? 'Add as Boxes'
                  : 'Add Stock'}
          </button>
          {single && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void add(false)}
              className="rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
            >
              Keep as Boxes
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setVariantId(null);
              setMessage(null);
              codeRef.current?.focus();
            }}
            className="rounded-md p-2 text-slate-600 hover:bg-white"
            aria-label="Cancel"
          >
            <X className="h-4 w-4" />
          </button>
          {single && variant.stock_quantity >= 1 && (
            <p className="basis-full text-xs text-slate-700">
              Is this box already counted in your stock?{' '}
              <button
                type="button"
                disabled={saving}
                onClick={() => void openFromStock()}
                className="font-medium text-emerald-700 underline underline-offset-2 hover:text-emerald-900 disabled:opacity-60"
              >
                Open 1 box from stock
              </button>
            </p>
          )}
          {isBox && !single && (
            <p className="basis-full text-xs text-slate-700">
              This product has no single pack, so the box cannot be unpacked.
            </p>
          )}
        </form>
      )}

      {message && (
        <p
          role="status"
          className={`mt-3 text-sm ${message.ok ? 'text-emerald-800' : 'text-amber-800'}`}
        >
          {message.text}
        </p>
      )}
    </section>
  );
};
