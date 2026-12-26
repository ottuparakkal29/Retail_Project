import React, { useRef, useState } from 'react';
import { CheckCircle2, Minus, Plus, Trash2 } from 'lucide-react';

import { BillItem, Product, ProductVariant } from '../types/inventory';
import { findByBarcode } from '../utils/barcode';
import { formatRupees } from '../utils/format';
import { playScanBeep } from '../utils/sound';
import { BarcodeScanInput } from './BarcodeScanInput';
import { ProductThumbnail } from './ProductThumbnail';

interface BillingViewProps {
  products: Product[];
  variants: ProductVariant[];
  /** Kept by the parent, so an open bill survives a visit to another page. */
  bill: BillItem[];
  onBillChange: (update: (bill: BillItem[]) => BillItem[]) => void;
  /** Resolves to an error message, or null when the sale was saved. */
  onCompleteSale: (bill: BillItem[]) => Promise<string | null>;
}

const STEP_BUTTON_CLASS =
  'flex h-9 w-9 items-center justify-center rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-35';

export const BillingView: React.FC<BillingViewProps> = ({
  products,
  variants,
  bill,
  onBillChange,
  onCompleteSale,
}) => {
  const [problem, setProblem] = useState('');
  const [completed, setCompleted] = useState<{ units: number; total: number } | null>(null);
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const savingRef = useRef(false);

  const lines = bill.flatMap((item) => {
    const variant = variants.find((v) => v.id === item.variantId);
    if (!variant) return [];
    const product = products.find((p) => p.id === variant.product_id);
    return [{ variant, product, quantity: item.quantity }];
  });
  const units = lines.reduce((sum, line) => sum + line.quantity, 0);
  const total = lines.reduce((sum, line) => sum + line.quantity * line.variant.price_rupees, 0);
  const hasShortage = lines.some((line) => line.quantity > line.variant.stock_quantity);

  const changeQuantity = (variantId: string, delta: number) => {
    if (savingRef.current) return;
    setProblem('');
    onBillChange((prev) =>
      prev
        .map((item) =>
          item.variantId === variantId ? { ...item, quantity: item.quantity + delta } : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleScan = (barcode: string) => {
    if (savingRef.current) return;
    setCompleted(null);
    const variant = findByBarcode(variants, barcode);
    if (!variant) {
      playScanBeep('error');
      setProblem(`${barcode} is not in your shop. Add it under Create Product first.`);
      return;
    }
    const inBill = bill.find((item) => item.variantId === variant.id)?.quantity ?? 0;
    if (inBill + 1 > variant.stock_quantity) {
      playScanBeep('error');
      const name = products.find((p) => p.id === variant.product_id)?.name ?? 'This item';
      setProblem(`${name} (${variant.label}) has only ${variant.stock_quantity} in stock.`);
      return;
    }
    playScanBeep('success');
    setProblem('');
    onBillChange((prev) =>
      prev.some((item) => item.variantId === variant.id)
        ? prev.map((item) =>
            item.variantId === variant.id ? { ...item, quantity: item.quantity + 1 } : item
          )
        : [...prev, { variantId: variant.id, quantity: 1 }]
    );
  };

  const handleComplete = async () => {
    if (savingRef.current || lines.length === 0) return;
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    const error = await onCompleteSale(
      lines.map((line) => ({ variantId: line.variant.id, quantity: line.quantity }))
    );
    savingRef.current = false;
    setSaving(false);
    if (error) {
      playScanBeep('error');
      setProblem(error);
      return;
    }
    playScanBeep('success');
    onBillChange(() => []);
    setCompleted({ units, total });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Billing</h1>
        <p className="mt-1 text-sm text-slate-600">
          Scan each item the customer is buying, then complete the sale.
        </p>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white p-6">
          <h2 className="text-base font-semibold text-slate-900">Scan Items</h2>
          <BarcodeScanInput onScan={handleScan} />
          {problem && (
            <p role="alert" className="mt-3 text-sm text-red-700">
              {problem}
            </p>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <h2 className="text-base font-semibold text-slate-900">Current Bill</h2>
            {lines.length > 0 && (
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setProblem('');
                  onBillChange(() => []);
                }}
                className="text-xs font-medium text-red-700 hover:text-red-800 disabled:opacity-60"
              >
                Clear bill
              </button>
            )}
          </div>

          {lines.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-600" role="status">
              {completed ? (
                <>
                  <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" aria-hidden="true" />
                  <p className="mt-2 text-base font-semibold text-slate-900">
                    Sale complete: {formatRupees(completed.total)}
                  </p>
                  <p className="mt-1">
                    {completed.units} {completed.units === 1 ? 'unit' : 'units'} taken out of stock.
                    Scan an item to start the next bill.
                  </p>
                </>
              ) : (
                'No items yet. Scan a barcode to start the bill.'
              )}
            </div>
          ) : (
            <ul className="divide-y divide-slate-200">
              {lines.map(({ variant, product, quantity }) => (
                <li key={variant.id} className="flex flex-wrap items-center gap-3 px-6 py-4">
                  <ProductThumbnail src={product?.image_url} alt={product?.name ?? ''} size="md" />
                  <div className="min-w-0 flex-1 basis-32">
                    <p className="truncate text-sm font-semibold text-slate-900">{product?.name}</p>
                    <p className="text-xs text-slate-600">
                      {variant.label} · {formatRupees(variant.price_rupees)}
                    </p>
                    {quantity > variant.stock_quantity && (
                      <p className="text-xs font-medium text-red-700">
                        Only {variant.stock_quantity} in stock
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => changeQuantity(variant.id, -1)}
                      aria-label={`One less ${product?.name}`}
                      className={STEP_BUTTON_CLASS}
                    >
                      {quantity === 1 ? (
                        <Trash2 className="h-3.5 w-3.5" />
                      ) : (
                        <Minus className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <span className="w-9 text-center font-mono text-sm font-semibold tabular-nums">
                      {quantity}
                    </span>
                    <button
                      type="button"
                      disabled={saving || quantity + 1 > variant.stock_quantity}
                      onClick={() => changeQuantity(variant.id, 1)}
                      aria-label={`One more ${product?.name}`}
                      className={STEP_BUTTON_CLASS}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="w-20 text-right text-sm font-semibold tabular-nums text-slate-900">
                    {formatRupees(quantity * variant.price_rupees)}
                  </p>
                </li>
              ))}
            </ul>
          )}

          {lines.length > 0 && (
            <div className="border-t border-slate-200 px-6 py-4 space-y-4">
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-slate-600">
                  Total ({units} {units === 1 ? 'unit' : 'units'})
                </span>
                <span className="text-2xl font-bold tabular-nums text-slate-900">
                  {formatRupees(total)}
                </span>
              </div>
              <button
                type="button"
                onClick={handleComplete}
                disabled={saving || hasShortage}
                className="w-full rounded-md bg-emerald-600 px-4 py-3 text-sm font-medium text-white hover:bg-emerald-700 transition-colors disabled:opacity-60"
              >
                {saving ? 'Saving…' : 'Complete Sale'}
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
