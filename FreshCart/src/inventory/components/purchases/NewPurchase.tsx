import React, { useEffect, useId, useRef, useState } from 'react';
import { PackageCheck, RotateCcw, Trash2 } from 'lucide-react';

import { errorMessage, InventoryData, setProductGst, StockChange } from '../../api';
import {
  linkPurchaseItems,
  lookupBarcode,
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
import { lineAmounts, netPrice, sizeIn } from '../../utils/purchase';
import { playScanBeep } from '../../utils/sound';
import { ProductThumbnail } from '../ProductThumbnail';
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
import { PriceStrip } from './PriceStrip';
import { ScanBar } from './ScanBar';
import {
  addNewItem,
  asOwnItem,
  createNewItems,
  draftFromBill,
  fillFromBarcode,
  isBarcode,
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
  'mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-right text-sm font-normal tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/15';
const RESULT =
  'mt-1 flex h-9 items-center justify-end whitespace-nowrap text-sm font-semibold tabular-nums text-slate-900';
const BOX_LABEL = 'min-w-0 text-[11px] font-medium text-slate-600';
/** What one line can put into stock; save_purchase has the same limit. */
const MAX_PACKS = 99999;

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
  const [cameraOpen, setCameraOpen] = useState(false);
  /** What the last scan did. */
  const [scanMessage, setScanMessage] = useState('');
  const [reading, setReading] = useState(false);
  const [scanProblem, setScanProblem] = useState('');
  const readingRef = useRef(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const savingRef = useRef(false);
  const supplierList = useId();

  useEffect(() => keepDraft(shopId, draft), [shopId, draft]);

  const change = (update: (prev: PurchaseDraft) => Partial<PurchaseDraft>) => {
    if (savingRef.current) return;
    setDraft((prev) => ({ ...prev, ...update(prev), requestId: crypto.randomUUID() }));
    setProblem('');
    setScanProblem('');
    setScanMessage('');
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
    const size = sizeIn(line);
    const packs = quantity * size;
    const priceFor = line.isTotal ? packs : size;
    const amounts = lineAmounts(
      Number(line.price),
      Number(line.discount ?? 0),
      packs,
      product?.gst_rate,
      draft.pricesWithGst,
      priceFor
    );
    return [{ line, variant, product, size, packs, amounts }];
  });
  const newItems = draft.newItems.map((item) => ({ item, ...stockItem(item) }));
  const itemCount = lines.length + draft.newItems.length;
  const allAmounts = [
    ...lines.map(({ amounts }) => amounts),
    ...newItems.map(({ item, quantity, priceFor }) =>
      lineAmounts(
        item.price,
        item.discount ?? 0,
        quantity,
        item.gstRate,
        draft.pricesWithGst,
        priceFor
      )
    ),
  ];
  const sumOf = (key: 'total' | 'gst' | 'usual' | 'saved') =>
    round(allAmounts.reduce((sum, amounts) => sum + (amounts?.[key] ?? 0), 0));
  const total = sumOf('total');
  const gst = sumOf('gst');
  const saved = sumOf('saved');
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
    const name = products.find((product) => product.id === variant.product_id)?.name ?? 'Item';
    setScanMessage(
      `Added ${cartonSize > 1 ? `1 carton of ${cartonSize} × ` : ''}${name}, ${variant.label}.`
    );
  };
  const openBill = async (code: string) => {
    if (readingRef.current || savingRef.current) return;
    setCameraOpen(false);
    if (itemCount > 0) {
      playScanBeep('error');
      setScanProblem('Save or clear the bill on this page first, then scan the next one.');
      return;
    }
    readingRef.current = true;
    setReading(true);
    setScanProblem('');
    setScanMessage('');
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
  const refuse = (message: string) => {
    playScanBeep('error');
    setScanMessage('');
    setScanProblem(message);
  };
  const addNew = (text: string) => {
    if (savingRef.current || readingRef.current) return;
    playScanBeep('success');
    change((prev) => ({ newItems: addNewItem(prev.newItems, text, variants) }));
    setScanMessage(`${text} is new for your shop. Fill in its details below.`);
    if (!isGtin(text)) return;
    lookupBarcode(text).then(
      (found) => {
        if (!found || savingRef.current) return;
        setDraft((prev) => ({
          ...prev,
          requestId: crypto.randomUUID(),
          newItems: prev.newItems.map((item) =>
            item.barcode === text ? fillFromBarcode(item, found, hsnCodes, variants) : item
          ),
        }));
      },
      // It only saves typing.
      () => {}
    );
  };
  /** False when it is a name instead of a code. */
  const handleCode = (code: string): boolean => {
    const bill = readBillCode(code);
    if (bill) {
      void openBill(bill);
      return true;
    }
    const variant = findByBarcode(variants, code);
    const carton = variant ? undefined : findByCarton(variants, code);
    if (variant) addItem(variant);
    else if (carton) addItem(carton, carton.carton_quantity ?? 1);
    else if (/^\d{14}$/.test(code))
      refuse(
        isGtin(code)
          ? `No item has the carton code ${code} yet. Scan a pack from inside the carton instead.`
          : `The carton code ${code} was not read right. Scan it again.`
      );
    else if (!isBarcode(code)) return false;
    else if (!validateBarcode(code, 'CODE128').valid) refuse(`${code} is not a barcode.`);
    else addNew(code);
    return true;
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
    const tooCheap = [
      ...lines.map(({ line, product }) => ({ ...line, name: product?.name })),
      ...draft.newItems,
    ].find(
      ({ price, discount = 0 }) =>
        Number(price) > 0 && !(netPrice(Number(price), Number(discount)) > 0)
    );
    if (tooCheap) return `The discount on ${tooCheap.name} is not less than its price. Check it.`;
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
          discount: Number(line.discount ?? 0),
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
      setCameraOpen(false);
      setScanProblem('');
      setScanMessage('');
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
        <ScanBar
          products={products}
          variants={variants}
          scannedBill={draft.scannedBill}
          busy={reading || saving}
          cameraOpen={cameraOpen}
          problem={scanProblem}
          message={reading ? 'Reading the bill…' : scanMessage}
          onCamera={(open) => {
            setScanProblem('');
            setCameraOpen(open);
          }}
          onScan={handleCode}
          onPick={addItem}
          onAddNew={addNew}
        />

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
          <h2 className="px-3.5 py-3 text-sm font-semibold text-slate-900">Items You Bought</h2>
          {itemCount === 0 && (
            <p className="border-t border-slate-200 px-3.5 py-8 text-center text-[13px] text-slate-600">
              Nothing here yet. Scan the first item, or the QR code of the bill.
            </p>
          )}
          <ul
            aria-label="Items on this purchase"
            className={`divide-y divide-slate-200 ${lines.length > 0 ? 'border-t border-slate-200' : ''}`}
          >
            {lines.map(({ line, variant, product, size, packs, amounts }) => {
              const name = product?.name ?? 'Item';
              const inCartons = line.cartonSize !== undefined;
              const isLoose = !!variant.is_loose;
              const carton = isLoose ? 'sack' : 'carton';
              const cartons =
                variant.carton_quantity && !inCartons ? packs / variant.carton_quantity : 0;
              const itemName = `${name} ${variant.label}`;
              const bought = line.isTotal
                ? 'for all kg'
                : inCartons
                  ? `a ${carton}`
                  : isLoose
                    ? 'a kg'
                    : variant.pack_quantity > 1
                      ? 'a carton'
                      : 'a pack';
              const net = netPrice(Number(line.price), Number(line.discount ?? 0));
              return (
                <li key={variant.id} className="space-y-2.5 px-3.5 py-3">
                  <div className="flex items-start gap-3">
                    <ProductThumbnail src={product?.image_url} alt="" size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-[13px] font-semibold text-slate-900">
                        {name}{' '}
                        <span className="font-normal text-slate-500">
                          {variant.label} ·{' '}
                          {product && product.gst_rate !== null
                            ? `${product.gst_rate}% GST`
                            : 'No GST rate'}
                        </span>
                      </p>
                      {!amounts && !!variant.cost_rupees && (
                        <p className="text-[11px] tabular-nums text-slate-500">
                          Last time you paid {formatRupees(variant.cost_rupees)} with GST
                        </p>
                      )}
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
                              return now
                                ? lineAsSingles(prev, now, variant, product, variants)
                                : {};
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
                                  line.scanned ?? [],
                                  1,
                                  false,
                                  Number(line.discount ?? 0)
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
                      {line.isTotal && !amounts && (
                        <p className="mt-1 text-[11px] font-medium text-[#15803D]">
                          Type the kg and what you paid for all of it. The price of 1 kg is worked
                          out for you.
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
                      className="flex h-8 w-7 items-center justify-center rounded text-slate-500 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-5">
                    <label className={BOX_LABEL}>
                      {inCartons ? `${isLoose ? 'Sacks' : 'Cartons'}` : isLoose ? 'Kg' : 'Quantity'}
                      <input
                        type="text"
                        inputMode={isLoose && !inCartons ? 'decimal' : 'numeric'}
                        autoComplete="off"
                        aria-label={`Quantity of ${itemName}`}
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
                    </label>
                    {(
                      [
                        ['price', `Standard ${bought}`, `Price of one ${itemName}`],
                        ['discount', 'Discount on it', `Discount on the price of ${itemName}`],
                      ] as const
                    ).map(([key, label, description]) => (
                      <label key={key} className={BOX_LABEL}>
                        <span className="block truncate">{label}</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          aria-label={description}
                          disabled={saving}
                          value={line[key] ?? ''}
                          placeholder={key === 'price' ? '₹ price' : '₹ 0'}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) =>
                            /^\d{0,6}(\.\d{0,2})?$/.test(e.target.value) &&
                            changeLine(variant.id, { [key]: e.target.value })
                          }
                          className={NUMBER}
                        />
                      </label>
                    ))}
                    <p className={BOX_LABEL}>
                      <span className="block truncate text-right">Actual {bought}</span>
                      <span className={RESULT}>{net > 0 ? `₹${formatAmount(net)}` : '–'}</span>
                    </p>
                    <p className={`${BOX_LABEL} col-span-2 sm:col-span-1`}>
                      <span className="block truncate text-right">Total with GST</span>
                      <span className={RESULT}>
                        {amounts ? `₹${formatAmount(amounts.total)}` : '–'}
                      </span>
                    </p>
                  </div>
                  {amounts && (
                    <PriceStrip
                      amounts={amounts}
                      packsInOne={variant.pack_quantity}
                      inside={size * variant.pack_quantity}
                      isLoose={isLoose}
                      selling={variant.price_rupees}
                      gstRate={product?.gst_rate}
                    />
                  )}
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
          <p className="border-t border-slate-200 px-3.5 py-3 text-[11px] text-slate-600">
            Want to add your own photo or many sizes of a new item?{' '}
            <button
              type="button"
              onClick={onCreateProduct}
              className="font-semibold text-[#15803D] underline underline-offset-2"
            >
              Create the product
            </button>{' '}
            first. This bill waits here for you.
          </p>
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
            { label: 'Items / Units', value: `${itemCount} / ${units}` },
            {
              label: `Standard total (${draft.pricesWithGst ? 'with' : 'before'} GST)`,
              value: `₹${formatAmount(sumOf('usual'))}`,
            },
            {
              label: 'Discount you saved',
              value: `${saved > 0 ? '-' : ''}₹${formatAmount(saved)}`,
              isSaving: saved > 0,
            },
            { label: 'Net before GST', value: `₹${formatAmount(round(total - gst))}` },
            { label: 'GST you paid', value: `₹${formatAmount(gst)}` },
          ].map(({ label, value, isSaving }) => (
            <div
              key={label}
              className={`flex justify-between gap-3 ${isSaving ? 'font-semibold text-emerald-700' : ''}`}
            >
              <dt>{label}</dt>
              <dd
                className={`whitespace-nowrap tabular-nums ${isSaving ? '' : 'font-medium text-slate-900'}`}
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
        <div className="flex items-center justify-between gap-3 rounded-md border border-emerald-300 bg-[#F0FDF4] px-3.5 py-2.5 text-[#15803D]">
          <span className="text-xs font-semibold tracking-wide">YOU PAY</span>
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
