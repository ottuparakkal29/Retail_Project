import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Minus, Plus, Trash2 } from 'lucide-react';

import {
  BILL_PAYMENTS,
  BillItem,
  BillPayment,
  OpenBill,
  Product,
  ProductVariant,
} from '../types/inventory';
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
  onCompleteSale: (bill: BillItem[], payment: BillPayment) => Promise<string | null>;
}

const CARD_CLASS = 'rounded-lg border border-slate-200 bg-white';
const CARD_TITLE_CLASS =
  'border-b border-slate-200 px-5 py-4 text-base font-semibold text-slate-900 sm:px-6';
const STEP_BUTTON_CLASS =
  'flex h-9 w-9 items-center justify-center text-slate-700 transition-colors hover:bg-slate-100 disabled:text-slate-300';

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
  // Chosen for every bill: a preset would be saved by mistake.
  const [payment, setPayment] = useState<BillPayment | null>(null);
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
    else {
      setEditingCustomer(false);
      setPayment(null);
    }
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
    if (savingRef.current || lines.length === 0 || !payment) return;
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    const error = await onCompleteSale(
      lines.map((line) => ({ variantId: line.variant.id, quantity: line.quantity })),
      payment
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

  const customer = bill && (
    <div className="px-5 py-4 sm:px-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] text-slate-600">Customer</p>
          <p className="truncate text-base font-semibold text-slate-900">
            {bill.customerName || 'Walk-in customer'}
          </p>
          {bill.customerPhone && (
            <p className="text-sm tabular-nums text-slate-600">{bill.customerPhone}</p>
          )}
        </div>
        {!editingCustomer && (
          <button
            type="button"
            onClick={() => setEditingCustomer(true)}
            className="shrink-0 py-1 text-sm font-medium text-emerald-700 hover:text-emerald-900"
          >
            {bill.customerName ? 'Edit' : 'Add details'}
          </button>
        )}
      </div>
      {editingCustomer && (
        <CustomerForm
          stacked
          initialName={bill.customerName}
          initialPhone={bill.customerPhone}
          submitLabel="Save customer"
          onSubmit={saveCustomer}
        />
      )}
    </div>
  );
  const problemMessage = problem && (
    <p
      role="alert"
      className="mt-4 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
    >
      {problem}
    </p>
  );
  const title = (
    <h1 className="text-2xl font-bold tracking-tight text-slate-900">
      {isOpen ? 'Current Bill' : 'Billing'}
    </h1>
  );

  if (!bill) {
    return (
      <div className="space-y-6">
        {title}
        <p role="status" className="text-sm text-slate-600">
          Loading the bill…
        </p>
      </div>
    );
  }

  if (!isOpen) {
    return (
      <div className="space-y-6">
        {title}
        {completed && (
          <p
            role="status"
            className="flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg border border-emerald-300 bg-emerald-50 px-5 py-3.5 text-sm text-emerald-900"
          >
            <CheckCircle2 className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <span className="font-semibold tabular-nums">
              Sale complete: {formatRupees(completed.total)}
            </span>
            <span>
              {completed.units} {completed.units === 1 ? 'unit' : 'units'} taken out of stock.
            </span>
          </p>
        )}
        <section className={CARD_CLASS}>
          <h2 className={CARD_TITLE_CLASS}>New Bill</h2>
          <div className="px-5 pb-6 pt-1 sm:px-6">
            {isScanner && (
              <p role="status" className="mt-3 text-sm text-slate-600">
                This phone is connected as the scanner. The camera opens when the bill starts.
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
          </div>
        </section>
        <RecentBills shopId={shopId} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        {title}
        <button
          type="button"
          disabled={saving}
          onClick={async () => setProblem((await onClearBill()) ?? '')}
          className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-red-300 hover:text-red-700 disabled:opacity-60"
        >
          {lines.length > 0 ? 'Clear bill' : 'Cancel bill'}
        </button>
      </div>

      {/* On phones the total is pinned to the bottom of the screen, which needs one flex column. */}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-6">
        <section className={`${CARD_CLASS} lg:col-start-1 lg:row-start-1`}>
          <h2 className={CARD_TITLE_CLASS}>Scan Items</h2>
          <div className="px-5 pb-5 pt-1 sm:px-6">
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
          </div>
        </section>

        <section className={`${CARD_CLASS} lg:col-start-1 lg:row-start-2`}>
          <h2 className={CARD_TITLE_CLASS}>Items</h2>
          {lines.length === 0 ? (
            <p role="status" className="px-6 py-12 text-center text-sm text-slate-600">
              No items yet. Scan a barcode to add the first one.
            </p>
          ) : (
            <table className="block w-full text-sm sm:table">
              <thead className="hidden sm:table-header-group">
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-[13px] text-slate-600">
                  <th scope="col" className="py-2.5 pl-6 pr-3 font-medium">
                    Item
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">
                    Price
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-center font-medium">
                    Quantity
                  </th>
                  <th scope="col" className="py-2.5 pl-3 pr-6 text-right font-medium">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody className="block divide-y divide-slate-200 sm:table-row-group">
                {lines.map(({ variant, product, quantity }) => (
                  <tr
                    key={variant.id}
                    className="flex flex-wrap items-center justify-between gap-y-3 px-5 py-4 sm:table-row sm:px-0 sm:py-0"
                  >
                    <td className="w-full sm:w-auto sm:py-3 sm:pl-6 sm:pr-3">
                      <div className="flex items-center gap-3.5">
                        <ProductThumbnail
                          src={product?.image_url}
                          alt={product?.name ?? ''}
                          size="md"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">{product?.name}</p>
                          <p className="text-[13px] text-slate-600">
                            {variant.label}
                            <span className="tabular-nums sm:hidden">
                              {' '}
                              · {formatRupees(variant.price_rupees)}
                            </span>
                          </p>
                          {quantity > variant.stock_quantity && (
                            <p className="text-[13px] font-medium text-red-700">
                              Only {variant.stock_quantity} in stock
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="hidden px-3 text-right tabular-nums text-slate-700 sm:table-cell">
                      {formatRupees(variant.price_rupees)}
                    </td>
                    <td className="sm:px-3">
                      <div className="mx-auto flex w-fit items-center overflow-hidden rounded-md border border-slate-300">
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
                        <span className="flex h-9 min-w-10 items-center justify-center border-x border-slate-300 px-2 font-semibold tabular-nums text-slate-900">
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
                    </td>
                    <td className="text-right font-semibold tabular-nums text-slate-900 sm:pl-3 sm:pr-6">
                      {formatRupees(quantity * variant.price_rupees)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className={`${CARD_CLASS} order-first lg:hidden`}>{customer}</section>

        <section
          aria-label="Bill summary"
          className={`${CARD_CLASS} sticky bottom-3 z-10 shadow-lg shadow-slate-900/10 lg:bottom-auto lg:top-6 lg:col-start-2 lg:row-start-1 lg:row-end-3 lg:shadow-none`}
        >
          <div className="hidden border-b border-slate-200 lg:block">{customer}</div>
          <fieldset className="px-4 pt-4 lg:px-6 lg:pt-5" disabled={saving}>
            <legend className="sr-only">Paid by</legend>
            <p aria-hidden="true" className="mb-2 hidden text-sm text-slate-600 lg:block">
              Paid by
            </p>
            <div className="grid grid-cols-3 gap-2">
              {BILL_PAYMENTS.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={payment === value}
                  onClick={() => setPayment(value)}
                  className={`rounded-md border py-2.5 text-sm font-semibold transition-colors ${
                    payment === value
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-700'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="flex items-center justify-between gap-4 p-4 lg:block lg:p-6">
            <div className="lg:flex lg:items-baseline lg:justify-between">
              <p className="text-sm text-slate-600">
                Total ({units} {units === 1 ? 'unit' : 'units'})
              </p>
              <p className="font-display text-2xl font-bold tracking-tight tabular-nums text-slate-900 lg:text-[1.75rem]">
                {formatRupees(total)}
              </p>
            </div>
            <button
              type="button"
              onClick={handleComplete}
              disabled={saving || hasShortage || lines.length === 0 || !payment}
              className="shrink-0 rounded-md bg-emerald-700 px-6 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600 lg:mt-5 lg:w-full"
            >
              {saving
                ? 'Saving…'
                : lines.length > 0 && !payment
                  ? 'Choose payment'
                  : 'Complete Sale'}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
