import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Minus, Plus, Trash2 } from 'lucide-react';

import { BillItem, OpenBill, Product, ProductVariant } from '../types/inventory';
import { findByBarcode } from '../utils/barcode';
import { isHandheld, openedForBilling } from '../utils/device';
import { formatRupees } from '../utils/format';
import { playScanBeep } from '../utils/sound';
import { BarcodeScanInput, ScanMethod } from './BarcodeScanInput';
import { ConnectPhone } from './ConnectPhone';
import { CustomerForm } from './CustomerForm';
import { ProductThumbnail } from './ProductThumbnail';
import { RecentBills } from './RecentBills';

interface BillingViewProps {
  products: Product[];
  variants: ProductVariant[];
  shopId: string;
  /** null until it has loaded. */
  bill: OpenBill | null;
  /** Tells the shop's other devices whether this phone is the scanner. */
  onScannerChange: (isScanner: boolean) => void;
  // Each resolves to an error message, or null when saved.
  onStartBill: (name: string, phone: string) => Promise<string | null>;
  onChangeItem: (variantId: string, delta: number) => Promise<string | null>;
  onClearBill: () => Promise<string | null>;
  onCompleteSale: (bill: BillItem[]) => Promise<string | null>;
}

const STEP_BUTTON_CLASS =
  'flex h-9 w-9 items-center justify-center rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-35';

export const BillingView: React.FC<BillingViewProps> = ({
  products,
  variants,
  shopId,
  bill,
  onScannerChange,
  onStartBill,
  onChangeItem,
  onClearBill,
  onCompleteSale,
}) => {
  const [problem, setProblem] = useState('');
  const [completed, setCompleted] = useState<{ units: number; total: number } | null>(null);
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const savingRef = useRef(false);

  // Kept between bills, so the scanner stays chosen for the next customer.
  const [method, setMethod] = useState<ScanMethod | null>(() =>
    openedForBilling() && isHandheld() ? 'camera' : null
  );
  const [ownCamera, setOwnCamera] = useState(isHandheld);
  const [editingCustomer, setEditingCustomer] = useState(false);

  const isScanner = method === 'camera' && isHandheld();
  useEffect(() => {
    onScannerChange(isScanner);
    return () => onScannerChange(false);
  }, [isScanner, onScannerChange]);

  const items = bill?.items ?? [];
  const lines = items.flatMap((item) => {
    const variant = variants.find((v) => v.id === item.variantId);
    if (!variant) return [];
    const product = products.find((p) => p.id === variant.product_id);
    return [{ variant, product, quantity: item.quantity }];
  });
  const units = lines.reduce((sum, line) => sum + line.quantity, 0);
  const total = lines.reduce((sum, line) => sum + line.quantity * line.variant.price_rupees, 0);
  const hasShortage = lines.some((line) => line.quantity > line.variant.stock_quantity);

  // The next bill has started, maybe on another device.
  const isOpen = !!bill && (bill.isStarted || items.length > 0);
  useEffect(() => {
    if (isOpen) setCompleted(null);
    else setEditingCustomer(false);
  }, [isOpen]);

  const changeQuantity = async (variantId: string, delta: number) => {
    if (savingRef.current) return;
    setProblem('');
    setProblem((await onChangeItem(variantId, delta)) ?? '');
  };

  const handleScan = async (barcode: string) => {
    if (savingRef.current) return;
    setCompleted(null);
    const variant = findByBarcode(variants, barcode);
    if (!variant) {
      playScanBeep('error');
      setProblem(`${barcode} is not in your shop. Add it under Create Product first.`);
      return;
    }
    const inBill = items.find((item) => item.variantId === variant.id)?.quantity ?? 0;
    if (inBill + 1 > variant.stock_quantity) {
      playScanBeep('error');
      const name = products.find((p) => p.id === variant.product_id)?.name ?? 'This item';
      setProblem(`${name} (${variant.label}) has only ${variant.stock_quantity} in stock.`);
      return;
    }
    const error = await onChangeItem(variant.id, 1);
    playScanBeep(error ? 'error' : 'success');
    setProblem(error ?? '');
  };

  const saveCustomer = async (name: string, phone: string) => {
    const error = await onStartBill(name, phone);
    setProblem(error ?? '');
    if (!error) setEditingCustomer(false);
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
    setCompleted({ units, total });
  };

  const heading = (
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-slate-900">Billing</h1>
      <p className="mt-1 text-sm text-slate-600">
        Enter the customer, scan each item, then complete the sale.
      </p>
    </div>
  );
  const problemMessage = problem && (
    <p role="alert" className="mt-3 text-sm text-red-700">
      {problem}
    </p>
  );

  if (!bill) {
    return (
      <div className="space-y-6">
        {heading}
        <p role="status" className="text-sm text-slate-600">
          Loading the bill…
        </p>
      </div>
    );
  }

  if (!isOpen) {
    return (
      <div className="space-y-6">
        {heading}
        {completed && (
          <div
            role="status"
            className="flex items-center gap-3 rounded-lg border border-emerald-600 bg-[#F0FDF4] px-6 py-4"
          >
            <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-700" aria-hidden="true" />
            <div>
              <p className="text-base font-semibold text-slate-900">
                Sale complete: {formatRupees(completed.total)}
              </p>
              <p className="text-sm text-slate-600">
                {completed.units} {completed.units === 1 ? 'unit' : 'units'} taken out of stock.
              </p>
            </div>
          </div>
        )}
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
          <section className="rounded-lg border border-slate-200 bg-white p-6">
            <h2 className="text-base font-semibold text-slate-900">New Bill</h2>
            {isScanner && (
              <p role="status" className="mt-2 text-sm text-emerald-800">
                This phone is connected as the scanner. The camera opens when the next bill starts.
              </p>
            )}
            <CustomerForm
              initialName=""
              initialPhone=""
              submitLabel="Start bill"
              onSubmit={saveCustomer}
              onSkip={() => saveCustomer('', '')}
            />
            {problemMessage}
          </section>
          <RecentBills shopId={shopId} />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {heading}

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white p-6">
          <h2 className="text-base font-semibold text-slate-900">Scan Items</h2>
          <BarcodeScanInput
            onScan={(barcode) => void handleScan(barcode)}
            defaultMethod={method}
            onMethodChange={setMethod}
            cameraPanel={
              ownCamera ? undefined : (
                <ConnectPhone
                  connected={bill.phoneConnected}
                  onUseThisCamera={() => setOwnCamera(true)}
                />
              )
            }
          />
          {problemMessage}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <h2 className="text-base font-semibold text-slate-900">Current Bill</h2>
            <button
              type="button"
              disabled={saving}
              onClick={async () => setProblem((await onClearBill()) ?? '')}
              className="text-xs font-medium text-red-700 hover:text-red-800 disabled:opacity-60"
            >
              {lines.length > 0 ? 'Clear bill' : 'Cancel bill'}
            </button>
          </div>

          <div className="border-b border-slate-200 px-6 py-3">
            {editingCustomer ? (
              <CustomerForm
                initialName={bill.customerName}
                initialPhone={bill.customerPhone}
                submitLabel="Save customer"
                onSubmit={saveCustomer}
              />
            ) : (
              <div className="flex items-center justify-between gap-3">
                <p className="min-w-0 truncate text-sm text-slate-700">
                  <span className="font-semibold text-slate-900">
                    {bill.customerName || 'Walk-in customer'}
                  </span>
                  {bill.customerPhone && ` · ${bill.customerPhone}`}
                </p>
                <button
                  type="button"
                  onClick={() => setEditingCustomer(true)}
                  className="shrink-0 text-xs font-medium text-emerald-700 hover:text-emerald-800"
                >
                  {bill.customerName ? 'Edit' : 'Add details'}
                </button>
              </div>
            )}
          </div>

          {lines.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-600" role="status">
              No items yet. Scan a barcode to add it.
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
