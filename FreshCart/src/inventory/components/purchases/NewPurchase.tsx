import React, { useEffect, useId, useRef, useState } from 'react';
import { Camera, CameraOff, PackageCheck, RotateCcw, Trash2 } from 'lucide-react';

import { errorMessage, StockChange } from '../../api';
import { Purchase, savePurchase, Supplier } from '../../purchasesApi';
import { Product, ProductVariant } from '../../types/inventory';
import { findByBarcode } from '../../utils/barcode';
import { formatAmount } from '../../utils/bill';
import { formatRupees, normalisePhone } from '../../utils/format';
import { round } from '../../utils/gst';
import { purchaseAmounts } from '../../utils/purchase';
import { playScanBeep } from '../../utils/sound';
import { CameraScanner } from '../CameraScanner';
import { ItemPicker } from '../ItemPicker';
import { DraftLine, emptyDraft, keepDraft, PurchaseDraft, readDraft, today } from './draft';

interface NewPurchaseProps {
  shopId: string;
  products: Product[];
  variants: ProductVariant[];
  suppliers: Supplier[];
  onSaved: (purchase: Purchase, changes: StockChange[]) => void;
  onCreateProduct: () => void;
}

const LABEL = 'block text-xs font-medium text-slate-700';
const FIELD =
  'mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 placeholder:text-slate-400 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/15';
const NUMBER =
  'h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-right text-sm tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/15';
/** Columns on a computer. A phone shows each item on two rows. */
const ROW =
  'grid grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,1fr)_1.75rem] items-center gap-x-2 px-3.5 md:grid-cols-[minmax(0,1fr)_4.5rem_6.5rem_6rem_1.75rem]';
const HEAD = 'text-[11px] font-semibold uppercase tracking-wide text-slate-500';

export const NewPurchase: React.FC<NewPurchaseProps> = ({
  shopId,
  products,
  variants,
  suppliers,
  onSaved,
  onCreateProduct,
}) => {
  const [draft, setDraft] = useState<PurchaseDraft>(() => readDraft(shopId));
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const savingRef = useRef(false);
  const pickerRef = useRef<HTMLInputElement>(null);
  const supplierList = useId();

  useEffect(() => keepDraft(shopId, draft), [shopId, draft]);

  const change = (update: (prev: PurchaseDraft) => Partial<PurchaseDraft>) => {
    if (savingRef.current) return;
    setDraft((prev) => ({ ...prev, ...update(prev), requestId: crypto.randomUUID() }));
    setProblem('');
  };
  const set = (values: Partial<PurchaseDraft>) => change(() => values);
  const changeLine = (variantId: string, values: Partial<DraftLine>) =>
    change((prev) => ({
      lines: prev.lines.map((line) =>
        line.variantId === variantId ? { ...line, ...values } : line
      ),
    }));

  // Items deleted from the shop since then are left out.
  const lines = draft.lines.flatMap((line) => {
    const variant = variants.find((v) => v.id === line.variantId);
    if (!variant) return [];
    const product = products.find((p) => p.id === variant.product_id);
    const quantity = Number(line.quantity);
    const price = Number(line.price);
    const amounts =
      quantity > 0 && price > 0
        ? purchaseAmounts(price, quantity, product?.gst_rate, draft.pricesWithGst)
        : null;
    return [{ line, variant, product, quantity, price, amounts }];
  });
  const total = round(lines.reduce((sum, { amounts }) => sum + (amounts?.total ?? 0), 0));
  const gst = round(lines.reduce((sum, { amounts }) => sum + (amounts?.gst ?? 0), 0));
  const units = lines.reduce((sum, { quantity }) => sum + quantity, 0);

  const addItem = (variant: ProductVariant) => {
    if (savingRef.current) return;
    playScanBeep('success');
    change(({ lines: before }) => ({
      lines: before.some((line) => line.variantId === variant.id)
        ? before.map((line) =>
            line.variantId === variant.id
              ? { ...line, quantity: String(Math.min(Number(line.quantity) + 1, 99999)) }
              : line
          )
        : [...before, { variantId: variant.id, quantity: '1', price: '' }],
    }));
  };
  const handleCode = (code: string) => {
    const variant = findByBarcode(variants, code);
    if (variant) return addItem(variant);
    playScanBeep('error');
    setProblem(`${code} is not in your shop. Create the product first, then add it here.`);
  };

  const handleSupplier = (supplierName: string) => {
    const known = suppliers.find(
      ({ name }) => name.toLowerCase() === supplierName.trim().toLowerCase()
    );
    set(
      known
        ? {
            supplierName,
            supplierPhone: known.phone ?? draft.supplierPhone,
            supplierGstin: known.gstin ?? draft.supplierGstin,
          }
        : { supplierName }
    );
  };

  const findProblem = (): string => {
    if (draft.supplierName.trim().length < 2) return 'Enter the supplier’s name.';
    if (draft.supplierPhone.trim() && !normalisePhone(draft.supplierPhone))
      return 'Enter a 10-digit phone number, or leave it empty.';
    if (!draft.billDate) return 'Choose the bill date.';
    const empty = lines.find(({ amounts }) => !amounts);
    if (empty)
      return `Enter the quantity and price of ${empty.product?.name ?? 'every item'} (${empty.variant.label}).`;
    return '';
  };

  const handleSave = async () => {
    if (savingRef.current || lines.length === 0) return;
    const found = findProblem();
    if (found) return setProblem(found);
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    try {
      const { purchase, changes } = await savePurchase({
        ...draft,
        supplierPhone: normalisePhone(draft.supplierPhone) ?? '',
        items: lines.map(({ variant, quantity, price }) => ({
          variantId: variant.id,
          quantity,
          price,
        })),
      });
      setDraft(emptyDraft(draft.pricesWithGst));
      setCameraOpen(false);
      onSaved(purchase, changes);
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="grid items-start gap-3.5 xl:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="min-w-0 space-y-3.5">
        <section
          aria-label="Supplier"
          className="grid gap-3 rounded-lg border border-slate-200 bg-white p-3.5 sm:grid-cols-2 lg:grid-cols-6"
        >
          <label className={`${LABEL} lg:col-span-2`}>
            Supplier Name
            <input
              type="text"
              list={supplierList}
              autoComplete="off"
              maxLength={100}
              value={draft.supplierName}
              placeholder="Who you bought from"
              onChange={(e) => handleSupplier(e.target.value)}
              className={FIELD}
            />
          </label>
          <datalist id={supplierList}>
            {suppliers.map(({ id, name }) => (
              <option key={id} value={name} />
            ))}
          </datalist>
          <label className={`${LABEL} lg:col-span-2`}>
            Supplier Phone
            <input
              type="tel"
              autoComplete="off"
              value={draft.supplierPhone}
              placeholder="Optional"
              onChange={(e) => set({ supplierPhone: e.target.value })}
              className={FIELD}
            />
          </label>
          <label className={`${LABEL} lg:col-span-2`}>
            Supplier GST Number
            <input
              type="text"
              autoComplete="off"
              maxLength={15}
              value={draft.supplierGstin}
              placeholder="Optional"
              onChange={(e) => set({ supplierGstin: e.target.value.toUpperCase() })}
              className={FIELD}
            />
          </label>
          <label className={`${LABEL} lg:col-span-3`}>
            Bill Number
            <input
              type="text"
              autoComplete="off"
              maxLength={50}
              value={draft.billNumber}
              placeholder="From the supplier’s bill"
              onChange={(e) => set({ billNumber: e.target.value })}
              className={FIELD}
            />
          </label>
          <label className={`${LABEL} lg:col-span-3`}>
            Bill Date
            <input
              type="date"
              max={today()}
              value={draft.billDate}
              onChange={(e) => set({ billDate: e.target.value })}
              className={FIELD}
            />
          </label>
        </section>

        <section
          aria-label="Purchase items"
          className="rounded-lg border border-slate-200 bg-white"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
            <h2 className="text-sm font-semibold text-slate-900">Items You Bought</h2>
            <button
              type="button"
              aria-pressed={cameraOpen}
              onClick={() => setCameraOpen(!cameraOpen)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {cameraOpen ? (
                <CameraOff className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {cameraOpen ? 'Close Camera' : 'Camera Scan'}
            </button>
          </div>
          {cameraOpen && (
            <div className="border-t border-slate-200 p-3.5">
              <CameraScanner onScan={handleCode} />
            </div>
          )}
          <div
            aria-hidden="true"
            className={`${ROW} hidden border-t border-slate-200 bg-slate-50/60 py-2.5 md:grid`}
          >
            <span className={HEAD}>Item</span>
            <span className={`${HEAD} text-right`}>Qty</span>
            <span className={`${HEAD} text-right`}>Price of one</span>
            <span className={`${HEAD} text-right`}>With GST</span>
            <span />
          </div>
          <ul
            aria-label="Items on this purchase"
            className="divide-y divide-slate-200 border-t border-slate-200"
          >
            {lines.map(({ line, variant, product, amounts }) => {
              const name = product?.name ?? 'Item';
              const isLoss = !!amounts && amounts.cost >= variant.price_rupees;
              return (
                <li key={variant.id} className={`${ROW} gap-y-2 py-2.5`}>
                  <div className="col-span-3 min-w-0 md:col-span-1">
                    <p className="break-words text-[13px] font-semibold text-slate-900">
                      {name}{' '}
                      <span className="font-normal text-slate-500">
                        {variant.label} ·{' '}
                        {product && product.gst_rate !== null
                          ? `${product.gst_rate}% GST`
                          : 'No GST rate'}
                      </span>
                    </p>
                    <p
                      className={`text-[11px] tabular-nums ${isLoss ? 'font-medium text-red-700' : 'text-slate-500'}`}
                    >
                      {amounts
                        ? `${isLoss ? 'No profit: you' : 'You'} pay ${formatRupees(amounts.cost)}, you sell at ${formatRupees(variant.price_rupees)}`
                        : variant.cost_rupees
                          ? `Last time you paid ${formatRupees(variant.cost_rupees)} with GST`
                          : `You sell at ${formatRupees(variant.price_rupees)}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      change((prev) => ({
                        lines: prev.lines.filter((other) => other.variantId !== variant.id),
                      }))
                    }
                    aria-label={`Remove ${name}`}
                    className="flex h-8 w-7 items-center justify-center rounded text-slate-500 hover:bg-red-50 hover:text-red-700 md:order-last"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    aria-label={`Quantity of ${name} ${variant.label}`}
                    disabled={saving}
                    value={line.quantity}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) =>
                      /^\d{0,5}$/.test(e.target.value) &&
                      changeLine(variant.id, { quantity: e.target.value })
                    }
                    className={NUMBER}
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    aria-label={`Price of one ${name} ${variant.label}`}
                    disabled={saving}
                    value={line.price}
                    placeholder="₹ price"
                    onFocus={(e) => e.target.select()}
                    onChange={(e) =>
                      /^\d{0,6}(\.\d{0,2})?$/.test(e.target.value) &&
                      changeLine(variant.id, { price: e.target.value })
                    }
                    className={NUMBER}
                  />
                  <p className="text-right text-[13px] font-semibold tabular-nums text-slate-900">
                    {amounts ? `₹${formatAmount(amounts.total)}` : '–'}
                  </p>
                </li>
              );
            })}
          </ul>
          <div className="space-y-2 rounded-b-lg border-t border-slate-200 bg-[#F0FDF4]/70 px-3.5 py-2.5 first:border-t-0">
            <ItemPicker
              products={products}
              variants={variants}
              inBill={() => 0}
              inputRef={pickerRef}
              onPick={addItem}
              onEnterCode={handleCode}
            />
            <p className="text-[11px] text-slate-600">
              Not in your shop yet?{' '}
              <button
                type="button"
                onClick={onCreateProduct}
                className="font-semibold text-[#15803D] underline underline-offset-2"
              >
                Create the product
              </button>{' '}
              with stock 0. This bill waits here for you.
            </p>
          </div>
        </section>
      </div>

      <section
        aria-label="Purchase summary"
        className="space-y-3.5 rounded-lg border border-slate-200 bg-white p-4"
      >
        <h2 className="border-b border-slate-200 pb-3.5 text-sm font-semibold text-slate-900">
          Purchase Summary
        </h2>
        <Choice
          label="Prices on this bill are"
          options={[
            { label: 'With GST', value: true },
            { label: 'Before GST', value: false },
          ]}
          value={draft.pricesWithGst}
          disabled={saving}
          onChange={(pricesWithGst) => set({ pricesWithGst })}
        />
        <dl className="space-y-2 text-[13px] text-slate-600">
          {[
            ['Items / Units', `${lines.length} / ${units}`],
            ['Before GST', `₹${formatAmount(round(total - gst))}`],
            ['GST you paid', `₹${formatAmount(gst)}`],
          ].map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3">
              <dt>{label}</dt>
              <dd className="font-medium tabular-nums text-slate-900">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="flex items-center justify-between gap-3 rounded-md border border-emerald-300 bg-[#F0FDF4] px-3.5 py-2.5 text-[#15803D]">
          <span className="text-xs font-semibold tracking-wide">TOTAL</span>
          <span className="font-display text-2xl font-bold tabular-nums">
            ₹{formatAmount(total)}
          </span>
        </div>
        <Choice
          label="Did you pay the supplier?"
          options={[
            { label: 'Paid', value: true },
            { label: 'Pay later', value: false },
          ]}
          value={draft.isPaid}
          disabled={saving}
          onChange={(isPaid) => set({ isPaid })}
        />
        {problem && (
          <p
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800"
          >
            {problem}
          </p>
        )}
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || lines.length === 0}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-[#15803D] px-4 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#166534] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <PackageCheck className="h-4 w-4" aria-hidden="true" />
            {saving ? 'Saving…' : 'Save & Add to Stock'}
          </button>
          <button
            type="button"
            onClick={() => set(emptyDraft(draft.pricesWithGst))}
            disabled={saving}
            className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-red-300 hover:text-red-700 disabled:opacity-60"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Clear
          </button>
        </div>
      </section>
    </div>
  );
};

const Choice: React.FC<{
  label: string;
  options: { label: string; value: boolean }[];
  value: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
}> = ({ label, options, value, disabled, onChange }) => (
  <div>
    <p className="text-xs font-medium text-slate-700">{label}</p>
    <div role="group" aria-label={label} className="mt-1.5 grid grid-cols-2 gap-2">
      {options.map((option) => (
        <button
          key={option.label}
          type="button"
          aria-pressed={value === option.value}
          disabled={disabled}
          onClick={() => onChange(option.value)}
          className={`rounded-md border px-2.5 py-2 text-xs font-semibold transition-colors ${
            value === option.value
              ? 'border-[#15803D] bg-[#F0FDF4] text-[#15803D]'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  </div>
);
