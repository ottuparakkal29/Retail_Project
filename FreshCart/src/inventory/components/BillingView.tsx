import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Clock,
  History,
  Phone,
  ReceiptText,
  ScanBarcode,
  User,
} from 'lucide-react';

import { FinishedBill, loadSavedBillTotals, loadShopReceiptDetails, StockChange } from '../api';
import { KnownCustomer } from '../customersApi';
import {
  BillPayment,
  OpenBill,
  PaymentMode,
  Product,
  ProductVariant,
  Refund,
  Sale,
  SavedBillTotals,
  ShopReceiptDetails,
} from '../types/inventory';
import { findByBarcode, findByCarton } from '../utils/barcode';
import { readBillCode } from '../utils/billCode';
import { BillLine, billLines, formatAmount, formatBillTime, openBillTotals } from '../utils/bill';
import { isHandheld, openedForBilling } from '../utils/device';
import { normalisePhone } from '../utils/format';
import { round } from '../utils/gst';
import { playScanBeep } from '../utils/sound';
import { ExpiryLot } from '../expiryApi';
import { expiryByItem } from '../utils/expiry';
import { BillItems } from './BillItems';
import { BillReceipt } from './BillReceipt';
import { BillSummary } from './BillSummary';
import { CameraScanner } from './CameraScanner';
import { ConnectPhone } from './ConnectPhone';
import { CustomerField } from './CustomerField';
import { PayLaterBox } from './credit/PayLaterBox';
import { RefundDialog } from './RefundDialog';
import { SavedBills } from './SavedBills';

interface BillingViewProps {
  products: Product[];
  variants: ProductVariant[];
  expiryLots: ExpiryLot[];
  shopId: string;
  shopName: string;
  /** null until it has loaded. */
  bill: OpenBill | null;
  /** Tells the shop's other devices whether this phone is the scanner. */
  onScannerChange: (isScanner: boolean) => void;
  // Each resolves to an error message, or null when saved.
  onSetCustomer: (name: string, phone: string) => Promise<string | null>;
  onChangeItem: (variantId: string, delta: number) => Promise<string | null>;
  onSetDiscount: (value: number, isPercent: boolean) => Promise<string | null>;
  onClearBill: () => Promise<string | null>;
  onFinishBill: (bill: FinishedBill) => Promise<{ sale: Sale } | { error: string }>;
  /** Shows stock that a refund has put back. */
  onStockChanged: (changes: StockChange[]) => void;
}

const FIELD_LABEL = 'flex items-center gap-1.5 text-xs font-medium text-slate-700';
const FIELD =
  'mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/15';

const TABS = [
  { id: 'counter', label: 'Counter Billing', Icon: ReceiptText },
  { id: 'saved', label: 'Saved Bills', Icon: History },
] as const;

/** Text typed over a saved value. It stops counting once the saved value changes. */
type Draft = { text: string; over: string } | null;
const shownText = (draft: Draft, saved: string) => (draft?.over === saved ? draft.text : saved);

export const BillingView: React.FC<BillingViewProps> = ({
  products,
  variants,
  expiryLots,
  shopId,
  shopName,
  bill,
  onScannerChange,
  onSetCustomer,
  onChangeItem,
  onSetDiscount,
  onClearBill,
  onFinishBill,
  onStockChanged,
}) => {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('counter');
  const [problem, setProblem] = useState('');
  const [name, setName] = useState<Draft>(null);
  const [phone, setPhone] = useState<Draft>(null);
  const [barcode, setBarcode] = useState('');
  const [payment, setPayment] = useState<BillPayment>('cash');
  const [cash, setCash] = useState('');
  // For a bill that is paid later: what is paid already now.
  const [paidNow, setPaidNow] = useState('');
  const [paidBy, setPaidBy] = useState<PaymentMode>('cash');
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const savingRef = useRef(false);
  // Shown at once, until the saved bill has it.
  const [newDiscount, setNewDiscount] = useState<{
    discount: number;
    isPercent: boolean;
    over: string;
  } | null>(null);
  const discountSave = useRef<Promise<string | null>>(Promise.resolve(null));
  const customerSave = useRef<Promise<string | null>>(Promise.resolve(null));
  const pickerRef = useRef<HTMLInputElement>(null);
  const [receipt, setReceipt] = useState<{ sale: Sale; printNow: boolean } | null>(null);

  const [refunding, setRefunding] = useState<Sale | null>(null);
  // Makes the saved bills load again.
  const [refundCount, setRefundCount] = useState(0);

  // Kept between bills, so the scanner stays on for the next customer.
  const [cameraOpen, setCameraOpen] = useState(() => openedForBilling() && isHandheld());
  // A computer first offers a phone as its scanner.
  const [ownCamera, setOwnCamera] = useState(isHandheld);
  const isScanner = cameraOpen && isHandheld();
  useEffect(() => {
    onScannerChange(isScanner);
    return () => onScannerChange(false);
  }, [isScanner, onScannerChange]);

  const [savedTotals, setSavedTotals] = useState<SavedBillTotals | null>(null);
  const [shop, setShop] = useState<ShopReceiptDetails | null>(null);
  // If these fail, the totals stay empty and the receipt says its details are missing.
  const refreshTotals = useCallback(() => loadSavedBillTotals().then(setSavedTotals, () => {}), []);
  const refreshShop = useCallback(() => loadShopReceiptDetails().then(setShop, () => {}), []);
  useEffect(() => {
    void refreshTotals();
    void refreshShop();
  }, [refreshTotals, refreshShop]);

  // Ready to type or scan straight away. On a phone this would open its keyboard.
  const isLoaded = !!bill;
  useEffect(() => {
    if (isLoaded && tab === 'counter' && !isHandheld()) pickerRef.current?.focus();
  }, [isLoaded, tab]);

  const closeReceipt = useCallback(() => {
    setReceipt(null);
    if (!isHandheld()) pickerRef.current?.focus();
  }, []);

  const openSaved = (sale: Sale) => {
    if (!shop) void refreshShop();
    setReceipt({ sale, printNow: false });
  };

  const startRefund = (sale: Sale) => {
    setReceipt(null);
    setRefunding(sale);
  };
  const leaveRefund = useCallback(() => {
    setReceipt(refunding && { sale: refunding, printNow: false });
    setRefunding(null);
  }, [refunding]);
  const handleRefunded = (refund: Refund, changes: StockChange[]) => {
    if (!refunding) return;
    onStockChanged(changes);
    playScanBeep('success');
    setReceipt({
      sale: { ...refunding, refunds: [...(refunding.refunds ?? []), refund] },
      printNow: false,
    });
    setRefunding(null);
    setRefundCount((count) => count + 1);
    void refreshTotals();
  };

  const expiry = useMemo(() => expiryByItem(expiryLots), [expiryLots]);
  const lines = billLines(bill?.items ?? [], products, variants);
  const savedDiscount = {
    discount: bill?.discount ?? 0,
    isPercent: bill?.discountIsPercent ?? true,
  };
  const savedKey = `${savedDiscount.discount} ${savedDiscount.isPercent}`;
  // Forgotten once used, or it would come back on the next bill.
  if (newDiscount && (newDiscount.over !== savedKey || lines.length === 0)) setNewDiscount(null);
  const billDiscount = newDiscount ?? savedDiscount;
  const totals = openBillTotals(lines, billDiscount);
  const hasShortage = lines.some((line) => line.item.quantity > line.variant.stock_quantity);

  const fail = (message: string) => {
    playScanBeep('error');
    setProblem(message);
  };

  const addItem = async (variant: ProductVariant, quantity = 1) => {
    if (savingRef.current) return;
    const inBill = bill?.items.find((item) => item.variantId === variant.id)?.quantity ?? 0;
    if (inBill + quantity > variant.stock_quantity) {
      const product = products.find((p) => p.id === variant.product_id)?.name ?? 'This item';
      return fail(`${product} (${variant.label}) has only ${variant.stock_quantity} in stock.`);
    }
    const error = await onChangeItem(variant.id, quantity);
    if (error) return fail(error);
    playScanBeep('success');
    setProblem('');
  };

  const handleScan = (code: string) => {
    if (savingRef.current) return;
    const variant = findByBarcode(variants, code);
    const carton = findByCarton(variants, code);
    if (variant) void addItem(variant);
    else if (carton) void addItem(carton, carton.carton_quantity ?? 1);
    else if (readBillCode(code))
      fail('This is the code of a bill. Scan it in Purchases to add its items to your stock.');
    else fail(`${code} is not in your shop. Add it under Create Product first.`);
  };

  const setQuantity = async (line: BillLine, quantity: number): Promise<boolean> => {
    if (savingRef.current) return false;
    if (quantity > line.item.quantity && quantity > line.variant.stock_quantity) {
      fail(
        `${line.product?.name ?? 'This item'} has only ${line.variant.stock_quantity} in stock.`
      );
      return false;
    }
    const error = await onChangeItem(line.variant.id, quantity - line.item.quantity);
    setProblem(error ?? '');
    return !error;
  };

  const setDiscount = async (value: number, isPercent: boolean) => {
    if (savingRef.current) return false;
    const isPossible = isPercent ? value <= 100 : value <= totals.subtotal;
    // Changing 150 rupees to percent starts again from 0.
    const isSwitch = isPercent !== billDiscount.isPercent;
    if (!isPossible && !isSwitch) {
      fail(
        isPercent
          ? 'A discount cannot be more than 100%.'
          : `The discount cannot be more than ₹${formatAmount(totals.subtotal)}.`
      );
      return false;
    }
    const discount = isPossible ? value : 0;
    setNewDiscount({ discount, isPercent, over: savedKey });
    // One after the other, so an older one cannot arrive last.
    discountSave.current = discountSave.current.then(async () => {
      const error = await onSetDiscount(discount, isPercent);
      if (error) setNewDiscount(null);
      setProblem(error ?? '');
      return error;
    });
    return !(await discountSave.current);
  };

  /** Saves the customer if it was changed. Resolves to an error message, or null. */
  const saveCustomer = (picked?: KnownCustomer): Promise<string | null> => {
    if (!bill) return Promise.resolve(null);
    const newName = (picked?.name ?? shownText(name, bill.customerName)).trim();
    const typedPhone = (picked?.phone ?? shownText(phone, bill.customerPhone)).trim();
    const newPhone = typedPhone ? normalisePhone(typedPhone) : '';
    if (newPhone === null)
      return Promise.resolve('Enter a 10-digit phone number, or leave it empty.');
    if (newName === bill.customerName && newPhone === bill.customerPhone)
      // Waits for one still being saved; if that failed there is nothing left to save.
      return customerSave.current.then(() => null);
    // One after the other, so an older one cannot arrive last.
    customerSave.current = customerSave.current.then(() => onSetCustomer(newName, newPhone));
    return customerSave.current;
  };

  /** Fills in a customer who came before, and goes on to the items. */
  const pickCustomer = async (picked: KnownCustomer) => {
    if (!bill || savingRef.current) return;
    // A number that was saved without a name keeps the name typed now.
    const customer = { ...picked, name: picked.name || shownText(name, bill.customerName) };
    setName({ text: customer.name, over: bill.customerName });
    setPhone({ text: customer.phone, over: bill.customerPhone });
    // After the page shows them, or leaving the box would save what was typed before.
    if (!isHandheld()) setTimeout(() => pickerRef.current?.focus());
    setProblem((await saveCustomer(customer)) ?? '');
  };

  const resetEntry = () => {
    customerSave.current = Promise.resolve(null);
    discountSave.current = Promise.resolve(null);
    setNewDiscount(null);
    setName(null);
    setPhone(null);
    setCash('');
    setPaidNow('');
    setPaidBy('cash');
    setPayment('cash');
    setProblem('');
  };

  const handleSave = async () => {
    if (savingRef.current || lines.length === 0) return;
    const cashReceived = payment === 'cash' && cash !== '' ? Number(cash) : null;
    if (cashReceived !== null && cashReceived < totals.total)
      return fail('The cash received is less than the total.');
    const credit = payment === 'credit' ? round(totals.total - Number(paidNow)) : 0;
    if (payment === 'credit') {
      if (credit <= 0) return fail('Everything is paid now. Choose Cash or UPI instead.');
      if (
        !shownText(name, bill?.customerName ?? '').trim() ||
        !shownText(phone, bill?.customerPhone ?? '').trim()
      )
        return fail('Type the customer’s name and phone number at the top to sell on credit.');
    }
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    // One typed just before the click may still be on its way.
    const discountError = await discountSave.current;
    // The total has gone back to the old one, so the next click saves what is shown.
    discountSave.current = Promise.resolve(null);
    const entryError = discountError ?? (await saveCustomer());
    const result = entryError
      ? { error: entryError }
      : await onFinishBill({
          items: lines.map((line) => line.item),
          total: totals.total,
          payment: payment === 'credit' && Number(paidNow) > 0 ? paidBy : payment,
          credit,
          cashReceived,
        });
    if ('sale' in result && !shop) await refreshShop();
    savingRef.current = false;
    setSaving(false);
    if ('error' in result) return fail(result.error);
    playScanBeep('success');
    resetEntry();
    void refreshTotals();
    setReceipt({ sale: result.sale, printNow: !isHandheld() });
  };

  const handleClear = async () => {
    // A customer still being saved would otherwise come back.
    await Promise.all([customerSave.current, discountSave.current]);
    const error = await onClearBill();
    if (error) return setProblem(error);
    resetEntry();
  };

  const counter = !bill ? (
    <p role="status" className="py-12 text-center text-sm text-slate-600">
      Loading the bill…
    </p>
  ) : (
    <>
      <section
        aria-label="Customer and scanner"
        className="flex flex-col rounded-lg border border-slate-200 bg-white p-3.5"
      >
        <div className="grid items-end gap-3 md:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_14rem]">
          <CustomerField
            field="name"
            label="Customer Name"
            Icon={User}
            placeholder="Walk-in Customer"
            shopId={shopId}
            value={shownText(name, bill.customerName)}
            disabled={saving}
            labelClassName={`${FIELD_LABEL} flex-wrap`}
            inputClassName={FIELD}
            onChange={(text) => setName({ text, over: bill.customerName })}
            onBlur={async () => setProblem((await saveCustomer()) ?? '')}
            onPick={(customer) => void pickCustomer(customer)}
          />
          <CustomerField
            field="phone"
            label="Phone Number"
            Icon={Phone}
            placeholder="10-digit mobile number"
            shopId={shopId}
            value={shownText(phone, bill.customerPhone)}
            disabled={saving}
            labelClassName={`${FIELD_LABEL} flex-wrap`}
            inputClassName={FIELD}
            onChange={(text) => setPhone({ text, over: bill.customerPhone })}
            onBlur={async () => setProblem((await saveCustomer()) ?? '')}
            onPick={(customer) => void pickCustomer(customer)}
          />
          <form
            className="flex items-end gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              const code = barcode.trim();
              setBarcode('');
              if (code) handleScan(code);
            }}
          >
            <label className={`${FIELD_LABEL} min-w-0 flex-1 flex-wrap`}>
              <ScanBarcode className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              Scan / USB Barcode
              <input
                type="text"
                autoComplete="off"
                value={barcode}
                placeholder="Barcode + Enter"
                onChange={(e) => setBarcode(e.target.value)}
                className={FIELD}
              />
            </label>
            <button
              type="submit"
              className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold leading-5 text-slate-800 hover:bg-slate-100"
            >
              Add
            </button>
          </form>
          <div className="space-y-1.5">
            <button
              type="button"
              aria-pressed={cameraOpen}
              onClick={() => setCameraOpen(!cameraOpen)}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-[#15803D] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#166534]"
            >
              {cameraOpen ? (
                <CameraOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Camera className="h-4 w-4" aria-hidden="true" />
              )}
              {cameraOpen ? 'Close Camera' : 'Camera Scan'}
            </button>
            <div className="flex flex-wrap items-center justify-between gap-x-2 rounded-md border border-emerald-300 bg-[#F0FDF4] px-2.5 py-1">
              <span className="whitespace-nowrap font-mono text-[11px] font-semibold text-[#15803D]">
                {bill.nextBillNumber || 'New bill'}
              </span>
              <BillClock />
            </div>
          </div>
        </div>

        {/* On a phone the camera stays on top, near the barcode being scanned. */}
        {cameraOpen && !receipt && !refunding && (
          <div className="max-xl:order-first max-xl:mb-4 max-xl:[&>*]:mt-0">
            {ownCamera ? (
              <CameraScanner onScan={handleScan} />
            ) : (
              <ConnectPhone
                connected={bill.phoneConnected}
                onUseThisCamera={() => setOwnCamera(true)}
              />
            )}
          </div>
        )}
        {!cameraOpen && bill.phoneConnected && (
          <p role="status" className="mt-3 flex items-center gap-2 text-xs text-slate-600">
            <span className="h-2 w-2 rounded-full bg-[#15803D]" aria-hidden="true" />
            Phone connected. Items scanned with the phone appear on this bill.
          </p>
        )}
      </section>

      <div className="grid items-start gap-3.5 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0">
          {problem && (
            <p
              role="alert"
              className="mb-3.5 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800 xl:hidden"
            >
              {problem}
            </p>
          )}
          <BillItems
            products={products}
            variants={variants}
            lines={lines}
            expiry={expiry}
            disabled={saving}
            pickerRef={pickerRef}
            onPick={(variant) => void addItem(variant)}
            onEnterCode={handleScan}
            onSetQuantity={setQuantity}
          />
          {/* Stays at the bottom of the screen until the summary below comes into view. */}
          <a
            href="#bill-summary"
            className="sticky bottom-3 z-10 mt-3.5 flex items-center justify-between gap-4 rounded-lg bg-[#15803D] px-4 py-3 text-white shadow-lg xl:hidden"
          >
            <span className="font-display text-lg font-bold tabular-nums">
              ₹{formatAmount(totals.total)}
            </span>
            <span className="text-[13px] font-semibold">Go to payment</span>
          </a>
        </div>
        <BillSummary
          billNumber={bill.nextBillNumber}
          itemCount={lines.length}
          totals={totals}
          discount={billDiscount.discount}
          discountIsPercent={billDiscount.isPercent}
          payment={payment}
          cash={cash}
          saving={saving}
          canSave={lines.length > 0 && !hasShortage}
          problem={problem}
          payLater={
            <PayLaterBox
              total={totals.total}
              paidNow={paidNow}
              paidBy={paidBy}
              phone={normalisePhone(shownText(phone, bill.customerPhone).trim()) ?? ''}
              hasName={!!shownText(name, bill.customerName).trim()}
              disabled={saving}
              onPaidNowChange={(typed) => {
                setPaidNow(typed);
                setProblem('');
              }}
              onPaidByChange={setPaidBy}
            />
          }
          onSetDiscount={setDiscount}
          onPaymentChange={(mode) => {
            setPayment(mode);
            setProblem('');
          }}
          onCashChange={setCash}
          onSave={() => void handleSave()}
          onClear={() => void handleClear()}
        />
      </div>
    </>
  );

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Counter Billing POS</h1>
          <p className="text-xs text-slate-600">
            Fast keyboard entry, barcode scanning, HSN GST breakdown &amp; thermal receipts.
          </p>
        </div>
        <div
          role="group"
          aria-label="Billing pages"
          className="inline-flex rounded-lg border border-slate-200 bg-white p-1"
        >
          {TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => {
                setTab(id);
                if (id === 'saved') void refreshTotals();
              }}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === id ? 'bg-[#15803D] text-white' : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {label}
              {id === 'saved' && savedTotals && (
                <span
                  className={`rounded px-1.5 text-[11px] tabular-nums ${
                    tab === id ? 'bg-white/20' : 'bg-slate-100'
                  }`}
                >
                  {savedTotals.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {tab === 'counter' ? (
        counter
      ) : (
        <SavedBills key={refundCount} shopId={shopId} totals={savedTotals} onOpen={openSaved} />
      )}

      {receipt && (
        <BillReceipt
          sale={receipt.sale}
          shopName={shopName}
          shop={shop}
          printNow={receipt.printNow && !!shop}
          onClose={closeReceipt}
          onRefund={startRefund}
        />
      )}
      {refunding && (
        <RefundDialog sale={refunding} onClose={leaveRefund} onRefunded={handleRefunded} />
      )}
    </div>
  );
};

const BillClock: React.FC = () => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 10000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <span className="flex items-center gap-1 whitespace-nowrap text-[10px] tabular-nums text-slate-600">
      <Clock className="h-3 w-3" aria-hidden="true" />
      {formatBillTime(now)}
    </span>
  );
};
