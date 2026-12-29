import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CircleCheck,
  PackageCheck,
  QrCode,
  RotateCcw,
  Trash2,
} from 'lucide-react';

import { errorMessage, InventoryData, setProductGst, StockChange } from '../../api';
import {
  linkPurchaseItems,
  Purchase,
  readSharedBill,
  savePurchase,
  Supplier,
} from '../../purchasesApi';
import { HsnCode, Product, ProductVariant } from '../../types/inventory';
import { findByBarcode, findByCarton, isGtin, validateBarcode } from '../../utils/barcode';
import { readBillCode } from '../../utils/billCode';
import { formatAmount } from '../../utils/bill';
import { formatKg, formatRupees, normalisePhone } from '../../utils/format';
import { round } from '../../utils/gst';
import { purchaseAmounts, sizeIn } from '../../utils/purchase';
import { playScanBeep } from '../../utils/sound';
import { CameraScanner } from '../CameraScanner';
import { ItemPicker } from '../ItemPicker';
import { count } from '../team/styles';
import { CartonChoice, InsideField } from './CartonChoice';
import { ExpiryField } from './ExpiryField';
import {
  DraftLine,
  emptyDraft,
  keepDraft,
  PurchaseDraft,
  readDraft,
  ScannedItem,
  today,
} from './draft';
import { NewItems } from './NewItems';
import {
  addNewItem,
  asOwnItem,
  createNewItems,
  draftFromBill,
  lineAsSingles,
  putLine,
  stockItem,
  withCreatedItems,
  withExpiry,
} from './scannedBill';

interface NewPurchaseProps {
  shopId: string;
  products: Product[];
  variants: ProductVariant[];
  suppliers: Supplier[];
  hsnCodes: HsnCode[];
  /** Loads the shop's items again. */
  onRefresh: () => Promise<InventoryData>;
  onSaved: (purchase: Purchase, changes: StockChange[]) => void;
  onCreateProduct: () => void;
}

const LABEL = 'block text-xs font-medium text-slate-700';
const FIELD =
  'mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 placeholder:text-slate-400 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/15';
const NUMBER =
  'h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-right text-sm tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/15';
/** What one line can put into stock; save_purchase has the same limit. */
const MAX_PACKS = 99999;
/** Columns on a computer. A phone shows each item on two rows. */
const ROW =
  'grid grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,1fr)_1.75rem] items-center gap-x-2 px-3.5 md:grid-cols-[minmax(0,1fr)_4.5rem_6.5rem_6rem_1.75rem]';
const HEAD = 'text-[11px] font-semibold uppercase tracking-wide text-slate-500';

export const NewPurchase: React.FC<NewPurchaseProps> = ({
  shopId,
  products,
  variants,
  suppliers,
  hsnCodes,
  onRefresh,
  onSaved,
  onCreateProduct,
}) => {
  const [draft, setDraft] = useState<PurchaseDraft>(() => readDraft(shopId));
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const [cameraOpen, setCameraOpen] = useState<'bill' | 'items' | null>(null);
  const [reading, setReading] = useState(false);
  const [scanProblem, setScanProblem] = useState('');
  const readingRef = useRef(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const savingRef = useRef(false);
  const pickerRef = useRef<HTMLInputElement>(null);
  const supplierList = useId();

  useEffect(() => keepDraft(shopId, draft), [shopId, draft]);

  const change = (update: (prev: PurchaseDraft) => Partial<PurchaseDraft>) => {
    if (savingRef.current) return;
    setDraft((prev) => ({ ...prev, ...update(prev), requestId: crypto.randomUUID() }));
    setProblem('');
    setScanProblem('');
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
    const size = sizeIn(line);
    const packs = quantity * size;
    const priceFor = line.isTotal ? packs : size;
    const amounts =
      packs > 0 && price > 0
        ? purchaseAmounts(price, packs, product?.gst_rate, draft.pricesWithGst, priceFor)
        : null;
    return [{ line, variant, product, size, packs, amounts }];
  });
  const newItems = draft.newItems.map((item) => ({ item, ...stockItem(item) }));
  const itemCount = lines.length + draft.newItems.length;
  const allAmounts = [
    ...lines.map(({ amounts }) => amounts),
    ...newItems.map(({ item, quantity, priceFor }) =>
      quantity > 0 && item.price > 0
        ? purchaseAmounts(item.price, quantity, item.gstRate, draft.pricesWithGst, priceFor)
        : null
    ),
  ];
  const total = round(allAmounts.reduce((sum, amounts) => sum + (amounts?.total ?? 0), 0));
  const gst = round(allAmounts.reduce((sum, amounts) => sum + (amounts?.gst ?? 0), 0));
  const units = Number(
    [...lines.map(({ packs }) => packs), ...newItems.map(({ quantity }) => quantity)]
      .reduce((sum, packs) => sum + packs, 0)
      .toFixed(3)
  );

  /** Adds one pack, or a carton of this many. */
  const addItem = (variant: ProductVariant, cartonSize = 1) => {
    if (savingRef.current) return;
    playScanBeep('success');
    change(({ lines: before }) => ({
      // A carton that goes into stock as single packs has its packs' line.
      lines: before.some((line) => line.boxId === variant.id)
        ? before.map((line) =>
            line.boxId === variant.id
              ? { ...line, quantity: String(Number(line.quantity) + 1) }
              : line
          )
        : putLine(before, variant.id, 1, 0, [], cartonSize, variant.is_loose),
    }));
  };
  const openBill = async (code: string) => {
    if (readingRef.current || savingRef.current) return;
    setCameraOpen(null);
    if (itemCount > 0) {
      playScanBeep('error');
      setScanProblem('Save or clear the bill on this page first, then scan the next one.');
      return;
    }
    readingRef.current = true;
    setReading(true);
    setScanProblem('');
    try {
      const bill = await readSharedBill(code);
      if (bill.is_saved)
        throw new Error(
          `Bill ${bill.bill_number} from ${bill.seller_name} is already in your purchases.`
        );
      setDraft(draftFromBill(bill, variants));
      setProblem('');
      playScanBeep('success');
    } catch (error) {
      playScanBeep('error');
      setScanProblem(errorMessage(error));
    } finally {
      readingRef.current = false;
      setReading(false);
    }
  };
  const handleCode = (code: string) => {
    const bill = readBillCode(code);
    if (bill) return void openBill(bill);
    const variant = findByBarcode(variants, code);
    if (variant) return addItem(variant);
    const carton = findByCarton(variants, code);
    if (carton) return addItem(carton, carton.carton_quantity ?? 1);
    if (/^\d{14}$/.test(code)) {
      playScanBeep('error');
      return setProblem(
        isGtin(code)
          ? `No item has the carton code ${code} yet. Scan a pack from inside the carton instead.`
          : `The carton code ${code} was not read right. Scan it again.`
      );
    }
    if (!validateBarcode(code, 'CODE128').valid && !/\p{L}/u.test(code)) {
      playScanBeep('error');
      return setProblem(`${code} is not a barcode or a name.`);
    }
    if (savingRef.current) return;
    playScanBeep('success');
    change((prev) => ({ newItems: addNewItem(prev.newItems, code, variants) }));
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
    const noSize = lines.find(
      ({ line, size }) => line.cartonSize !== undefined && !(size >= 2 && size <= 10000)
    );
    if (noSize)
      return noSize.variant.is_loose
        ? `Enter how many kg are in one sack of ${noSize.product?.name}, 2 to 10000.`
        : `Enter how many packs are in one carton of ${noSize.product?.name}, 2 to 10000.`;
    const empty = lines.find(({ amounts }) => !amounts);
    if (empty)
      return `Enter the quantity and price of ${empty.product?.name ?? 'every item'} (${empty.variant.label}).`;
    const tooMany = [
      ...lines.map(({ product, packs }) => ({ name: product?.name, packs })),
      ...newItems.map(({ item, quantity }) => ({ name: item.name, packs: quantity })),
    ].find(({ packs }) => packs > MAX_PACKS);
    if (tooMany)
      return `One item can have up to ${MAX_PACKS.toLocaleString('en-IN')} packs on a bill. Check the quantity of ${tooMany.name}.`;
    const isEarly = (expiresOn?: string) => !!expiresOn && expiresOn < draft.billDate;
    const early =
      lines.find(({ line }) => isEarly(line.expiresOn))?.product?.name ??
      draft.newItems.find((item) => isEarly(item.expiresOn))?.name;
    if (early !== undefined)
      return `The expiry date of ${early || 'the new item'} is before the bill date. Check it.`;
    for (const { item, barcode } of newItems) {
      if (item.name.trim().length < 2) return `Type the name of the new item ${item.barcode}.`;
      if (!(item.weightValue > 0)) return `Enter the size of ${item.name}.`;
      if (!(item.quantity > 0 && item.price > 0))
        return `Enter the quantity and price of ${item.name} (${item.label}).`;
      if (
        item.typed?.inside !== undefined &&
        !(item.packQuantity >= 2 && item.packQuantity <= 10000)
      )
        return `Enter how many packs are in one carton of ${item.name}, 2 to 10000.`;
      if (item.asSingles && item.singleBarcode !== undefined) {
        if (!/^[ -~]{3,36}$/.test(item.singleBarcode.trim()))
          return `Scan the barcode on one pack of ${item.name}.`;
        if (barcode === item.barcode)
          return `One pack of ${item.name} cannot have the carton’s own barcode.`;
      }
    }
    const unpriced = draft.newItems.find(
      (item) => !item.isLoose && !(Number(item.sellingPrice) > 0)
    );
    if (unpriced) return `Enter your selling price of ${unpriced.name} (${unpriced.label}).`;
    const noGst = draft.newItems.find((item) => !item.hsnCode);
    if (noGst) return `Choose the HSN code of ${noGst.name} (${noGst.label}).`;
    return '';
  };

  const handleSetGst = async (product: Product, hsnCode: string) => {
    try {
      await setProductGst(product.id, hsnCode, product.is_tax_inclusive);
      await onRefresh();
    } catch (error) {
      setProblem(errorMessage(error));
    }
  };

  const handleSave = async () => {
    if (savingRef.current || readingRef.current || itemCount === 0) return;
    const found = findProblem();
    if (found) return setProblem(found);
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    try {
      let ready = draft;
      let shopVariants = variants;
      if (draft.newItems.length > 0) {
        // Some may be there already, when an earlier try stopped halfway.
        ready = withCreatedItems(draft, (await onRefresh()).variants);
        await createNewItems(ready.newItems, shopId, variants);
        shopVariants = (await onRefresh()).variants;
        ready = withCreatedItems(ready, shopVariants);
        // If only the last step fails, the next try sends the same purchase again.
        setDraft(ready);
        if (ready.newItems.length > 0)
          throw new Error('A new item could not be created. Try again.');
      }
      const bought = ready.lines.filter((line) =>
        shopVariants.some((variant) => variant.id === line.variantId)
      );
      const { purchase, changes } = await savePurchase({
        ...ready,
        supplierPhone: normalisePhone(ready.supplierPhone) ?? '',
        items: bought.map((line) => ({
          variantId: line.variantId,
          quantity: Number(line.quantity) * sizeIn(line),
          price: Number(line.price),
          priceFor: sizeIn(line),
          isTotal: line.isTotal,
          expiresOn: line.expiresOn,
        })),
      });
      const links = bought.flatMap(({ variantId, scanned = [] }) =>
        scanned.flatMap(({ sellerVariantId }) =>
          sellerVariantId ? [{ sellerVariantId, variantId }] : []
        )
      );
      // Only saves time on the next bill, so the purchase does not depend on it.
      if (links.length > 0) linkPurchaseItems(links).catch(() => {});
      setDraft(emptyDraft(ready.pricesWithGst));
      setCameraOpen(null);
      setScanProblem('');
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
          aria-label="Scan a bill"
          className="rounded-lg border border-emerald-300 bg-[#F0FDF4] p-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 basis-60 items-start gap-2.5">
              {draft.scannedBill ? (
                <CircleCheck
                  className="mt-0.5 h-5 w-5 shrink-0 text-[#15803D]"
                  aria-hidden="true"
                />
              ) : (
                <QrCode className="mt-0.5 h-5 w-5 shrink-0 text-[#15803D]" aria-hidden="true" />
              )}
              {draft.scannedBill ? (
                <p role="status" className="min-w-0 break-words text-[13px] text-slate-700">
                  <span className="font-semibold text-slate-900">
                    Bill {draft.scannedBill.number} from {draft.scannedBill.seller} is filled in.
                  </span>{' '}
                  {draft.scannedBill.itemCount}{' '}
                  {draft.scannedBill.itemCount === 1 ? 'item' : 'items'}, bill total{' '}
                  {formatRupees(draft.scannedBill.total)}. Check the items, then save.
                </p>
              ) : (
                <p className="min-w-0 text-[13px] text-slate-700">
                  <span className="font-semibold text-slate-900">
                    Bought from a FreshCart shop?
                  </span>{' '}
                  Scan the QR code on the bill. The supplier, GST, items and prices fill in by
                  themselves.
                </p>
              )}
            </div>
            {!draft.scannedBill && (
              <button
                type="button"
                aria-pressed={cameraOpen === 'bill'}
                disabled={reading || saving}
                onClick={() => {
                  setScanProblem('');
                  setCameraOpen(cameraOpen === 'bill' ? null : 'bill');
                }}
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md bg-[#15803D] px-4 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#166534] disabled:opacity-60"
              >
                {cameraOpen === 'bill' ? (
                  <CameraOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Camera className="h-4 w-4" aria-hidden="true" />
                )}
                {reading
                  ? 'Reading the bill…'
                  : cameraOpen === 'bill'
                    ? 'Close Camera'
                    : 'Scan Bill'}
              </button>
            )}
          </div>
          {scanProblem && (
            <p role="alert" className="mt-2.5 text-[13px] font-medium text-red-700">
              {scanProblem}
            </p>
          )}
          {cameraOpen === 'bill' && <CameraScanner onScan={handleCode} readsBills />}
        </section>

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
              aria-pressed={cameraOpen === 'items'}
              onClick={() => setCameraOpen(cameraOpen === 'items' ? null : 'items')}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {cameraOpen === 'items' ? (
                <CameraOff className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {cameraOpen === 'items' ? 'Close Camera' : 'Camera Scan'}
            </button>
          </div>
          {cameraOpen === 'items' && (
            <div className="border-t border-slate-200 p-3.5">
              <CameraScanner onScan={handleCode} readsBills />
            </div>
          )}
          <div
            aria-hidden="true"
            className={`${ROW} hidden border-t border-slate-200 bg-slate-50/60 py-2.5 md:grid`}
          >
            <span className={HEAD}>Item</span>
            <span className={`${HEAD} text-right`}>Qty</span>
            <span className={`${HEAD} text-right`}>Price</span>
            <span className={`${HEAD} text-right`}>With GST</span>
            <span />
          </div>
          <ul
            aria-label="Items on this purchase"
            className="divide-y divide-slate-200 border-t border-slate-200"
          >
            {lines.map(({ line, variant, product, size, packs, amounts }) => {
              const name = product?.name ?? 'Item';
              const inCartons = line.cartonSize !== undefined;
              const isLoose = !!variant.is_loose;
              const carton = isLoose ? 'sack' : 'carton';
              const cartons =
                variant.carton_quantity && !inCartons ? packs / variant.carton_quantity : 0;
              const isPriced = variant.price_rupees > 0;
              const isLoss = isPriced && !!amounts && amounts.cost >= variant.price_rupees;
              const selling = isPriced
                ? `you sell at ${formatRupees(variant.price_rupees)}`
                : 'set the selling price in Repacking';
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
                        ? `${isLoss ? 'No profit: you' : 'You'} pay ${formatRupees(amounts.cost)}, ${selling}`
                        : variant.cost_rupees
                          ? `Last time you paid ${formatRupees(variant.cost_rupees)} with GST`
                          : selling.charAt(0).toUpperCase() + selling.slice(1)}
                    </p>
                    {cartons >= 1 && (
                      <p className="text-[11px] tabular-nums text-slate-500">
                        {count(Math.floor(cartons), carton)} of {variant.carton_quantity}
                        {isLoose && ' kg'}
                        {cartons % 1 !== 0 &&
                          ` + ${Number((packs % (variant.carton_quantity ?? 1)).toFixed(3))} more`}
                      </p>
                    )}
                    {variant.is_loose && (
                      <p className="text-[11px] tabular-nums text-slate-500">
                        Loose, in kg. {formatKg(variant.stock_quantity)} in stock now.
                      </p>
                    )}
                    {variant.pack_quantity > 1 && product ? (
                      <CartonChoice
                        label="Put in stock as"
                        name={`${name} ${variant.label}`}
                        options={['Carton', `${variant.pack_quantity} single packs`]}
                        chosen={0}
                        disabled={saving}
                        onChange={() =>
                          change((prev) => {
                            const now = prev.lines.find((l) => l.variantId === variant.id);
                            return now ? lineAsSingles(prev, now, variant, product, variants) : {};
                          })
                        }
                      />
                    ) : line.boxId ? (
                      <CartonChoice
                        label="Put in stock as"
                        name={`${name} ${variant.label}`}
                        options={['Carton', `${line.cartonSize} single packs`]}
                        chosen={1}
                        disabled={saving}
                        onChange={() =>
                          change((prev) => ({
                            lines: withExpiry(
                              putLine(
                                prev.lines.filter((other) => other.variantId !== variant.id),
                                line.boxId!,
                                Number(line.quantity),
                                Number(line.price),
                                line.scanned ?? []
                              ),
                              line.boxId!,
                              line.expiresOn
                            ),
                          }))
                        }
                      />
                    ) : (
                      <CartonChoice
                        label={isLoose ? 'Price is for' : 'Bought by the'}
                        name={`${name} ${variant.label}`}
                        options={isLoose ? ['1 kg', 'A sack', 'All kg'] : ['Pack', 'Carton']}
                        chosen={line.isTotal ? 2 : inCartons ? 1 : 0}
                        disabled={saving}
                        // What is typed stays, and then counts for the other one.
                        onChange={(index) =>
                          changeLine(variant.id, {
                            isTotal: index === 2 || undefined,
                            cartonSize:
                              index === 1 ? String(variant.carton_quantity ?? '') : undefined,
                            ...(index === 1 &&
                              Number(line.quantity) % 1 !== 0 && {
                                quantity: String(Math.floor(Number(line.quantity)) || ''),
                              }),
                          })
                        }
                      >
                        {inCartons && (
                          <InsideField
                            name={`${name} ${variant.label}`}
                            isLoose={isLoose}
                            value={line.cartonSize ?? ''}
                            disabled={saving}
                            onChange={(cartonSize) => changeLine(variant.id, { cartonSize })}
                          />
                        )}
                      </CartonChoice>
                    )}
                    {line.isTotal && (
                      <p className="mt-1 text-[11px] font-medium tabular-nums text-[#15803D]">
                        {amounts
                          ? `${formatRupees(amounts.total)} for ${formatKg(packs)}: 1 kg costs you ${formatRupees(amounts.cost)}.`
                          : 'Type the kg and what you paid for all of it. The price of 1 kg is worked out for you.'}
                      </p>
                    )}
                    {inCartons && packs > 0 && (
                      <p className="mt-1 text-[11px] font-medium tabular-nums text-[#15803D]">
                        {count(Number(line.quantity), carton)} of {size}
                        {isLoose
                          ? ` kg: ${formatKg(packs)} go into your stock.`
                          : `: ${packs.toLocaleString('en-IN')} single packs go into your stock.`}
                      </p>
                    )}
                    <ExpiryField
                      name={`${name} ${variant.label}`}
                      value={line.expiresOn}
                      disabled={saving}
                      onChange={(expiresOn) => changeLine(variant.id, { expiresOn })}
                    />
                    {line.scanned?.map((item) => (
                      <OnBill
                        key={item.sellerVariantId ?? item.name}
                        item={item}
                        product={product}
                        variant={variant}
                        saving={saving}
                        canUseHsn={hsnCodes.some((code) => code.hsn_code === item.hsnCode)}
                        onUseHsn={handleSetGst}
                      />
                    ))}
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
                    inputMode={isLoose && !inCartons ? 'decimal' : 'numeric'}
                    autoComplete="off"
                    aria-label={`Quantity of ${name} ${variant.label}`}
                    disabled={saving}
                    value={line.quantity}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) =>
                      (isLoose && !inCartons ? /^\d{0,5}(\.\d{0,3})?$/ : /^\d{0,5}$/).test(
                        e.target.value
                      ) && changeLine(variant.id, { quantity: e.target.value })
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
                    placeholder={
                      line.isTotal ? '₹ for all' : inCartons ? `₹ a ${carton}` : '₹ price'
                    }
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
          {draft.newItems.length > 0 && (
            <NewItems
              items={draft.newItems}
              products={products}
              variants={variants}
              hsnCodes={hsnCodes}
              shopId={shopId}
              pricesWithGst={draft.pricesWithGst}
              saving={saving}
              onChange={(item, values) =>
                change((prev) => ({
                  newItems: prev.newItems.map((other) =>
                    other.barcode === item.barcode ? { ...other, ...values } : other
                  ),
                }))
              }
              onRemove={(item) =>
                change((prev) => ({
                  newItems: prev.newItems.filter((other) => other.barcode !== item.barcode),
                }))
              }
              onUseOwn={(item, variant) => {
                if (savingRef.current) return;
                setDraft((prev) => asOwnItem(prev, item, variant));
                setProblem('');
              }}
            />
          )}
          <div className="space-y-2 rounded-b-lg border-t border-slate-200 bg-[#F0FDF4]/70 px-3.5 py-2.5 first:border-t-0">
            <ItemPicker
              products={products}
              variants={variants}
              inBill={() => 0}
              inputRef={pickerRef}
              onPick={addItem}
              onEnterCode={handleCode}
              canAddNew
            />
            <p className="text-[11px] text-slate-600">
              Scan a pack to add 1, or its carton to add everything inside. Not in your shop yet?
              Scan its barcode or type its name, and add it right here. For a photo or many sizes,{' '}
              <button
                type="button"
                onClick={onCreateProduct}
                className="font-semibold text-[#15803D] underline underline-offset-2"
              >
                create the product
              </button>{' '}
              first. This bill waits here for you.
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
          // The prices of a scanned bill are always with GST.
          disabled={saving || !!draft.scannedBill}
          onChange={(pricesWithGst) => set({ pricesWithGst })}
        />
        <dl className="space-y-2 text-[13px] text-slate-600">
          {[
            ['Items / Units', `${itemCount} / ${units}`],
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
            disabled={saving || reading || itemCount === 0}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-[#15803D] px-4 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#166534] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <PackageCheck className="h-4 w-4" aria-hidden="true" />
            {saving ? 'Saving…' : 'Save & Update Stock'}
          </button>
          <button
            type="button"
            onClick={() => {
              set(emptyDraft(draft.pricesWithGst));
              setScanProblem('');
            }}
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

/** What the supplier's bill says about an item, where it differs from the shop's own item. */
const OnBill: React.FC<{
  item: ScannedItem;
  product: Product | undefined;
  variant: ProductVariant;
  saving: boolean;
  canUseHsn: boolean;
  onUseHsn: (product: Product, hsnCode: string) => Promise<void>;
}> = ({ item, product, variant, saving, canUseHsn, onUseHsn }) => {
  const [busy, setBusy] = useState(false);
  const isOtherName =
    `${item.name} ${item.label}`.toLowerCase() !==
    `${product?.name} ${variant.label}`.toLowerCase();
  const rate = product?.gst_rate ?? null;
  const isOtherRate = item.gstRate !== null && item.gstRate !== rate;
  return (
    <>
      {isOtherName && (
        <p className="break-words text-[11px] text-slate-500">
          On the bill: {item.name} {item.label}
        </p>
      )}
      {isOtherRate && (
        <p className="text-[11px] font-medium text-amber-800">
          The bill has {item.gstRate}% GST, your item has{' '}
          {rate === null ? 'no GST rate' : `${rate}%`}.{' '}
          {rate === null && product && item.hsnCode && canUseHsn && (
            <button
              type="button"
              disabled={saving || busy}
              onClick={async () => {
                setBusy(true);
                await onUseHsn(product, item.hsnCode!);
                setBusy(false);
              }}
              className="font-semibold text-[#15803D] underline underline-offset-2"
            >
              {busy ? 'Saving…' : `Use ${item.gstRate}%`}
            </button>
          )}
        </p>
      )}
    </>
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
