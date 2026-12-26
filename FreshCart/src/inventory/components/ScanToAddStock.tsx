import React, { useRef, useState } from 'react';
import { PackagePlus, X } from 'lucide-react';

import { Product, ProductVariant, StockMutationResult, TransactionReason } from '../types/inventory';
import { findByBarcode } from '../utils/barcode';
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
  onUnknownBarcode,
}) => {
  const [variantId, setVariantId] = useState<string | null>(null);
  const [units, setUnits] = useState('');
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a second submit in the same moment; a ref does not.
  const savingRef = useRef(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  const variant = variants.find((v) => v.id === variantId);
  const product = products.find((p) => p.id === variant?.product_id);

  const handleScan = (scanned: string) => {
    setMessage(null);
    const match = findByBarcode(variants, scanned);
    if (match) {
      playScanBeep('success');
      setUnits('');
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

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!variant || savingRef.current) return;
    const quantity = Number(units);
    // The upper limit catches a barcode scanned into the units box by mistake.
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 100000) {
      setMessage({ ok: false, text: 'Enter the number of units as a whole number, 1 to 100000.' });
      return;
    }
    savingRef.current = true;
    setSaving(true);
    const result = await onAddStock(variant.id, quantity, 'RESTOCK');
    savingRef.current = false;
    setSaving(false);
    if (!result.ok || !result.variant) {
      setMessage({ ok: false, text: result.message ?? 'Stock was not added. Please try again.' });
      return;
    }
    setMessage({
      ok: true,
      text: `Added ${quantity} to ${product?.name ?? 'item'} (${result.variant.label}). Now ${result.variant.stock_quantity} in stock.`,
    });
    setVariantId(null);
    codeRef.current?.focus();
  };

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
          onSubmit={handleAdd}
          noValidate
          className="mt-4 flex flex-wrap items-center gap-4 rounded-md border border-emerald-200 bg-[#F0FDF4] p-4"
        >
          <ProductThumbnail src={product?.image_url} alt={product?.name ?? ''} size="md" />
          <div className="min-w-0 flex-1 basis-48">
            <p className="text-sm font-semibold text-slate-900">{product?.name}</p>
            <p className="text-xs text-slate-600">
              {variant.label} · {formatRupees(variant.price_rupees)} · {variant.stock_quantity} in
              stock now
            </p>
          </div>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            autoFocus
            value={units}
            onChange={(e) => setUnits(e.target.value)}
            placeholder="Units"
            aria-label="Units to add"
            className={`${INPUT_CLASS} w-28`}
          />
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            <PackagePlus className="h-4 w-4" />
            {saving ? 'Adding…' : 'Add Stock'}
          </button>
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
