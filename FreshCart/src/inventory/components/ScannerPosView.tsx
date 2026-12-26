import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Flashlight,
  FlashlightOff,
  Minus,
  PackagePlus,
  Plus,
  ScanBarcode,
  Undo2,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import {
  InventoryTransaction,
  Product,
  ProductVariant,
  TransactionReason,
} from '../types/inventory';
import { formatRupees, formatTimeShort, getStockStatus } from '../utils/format';
import { playScanBeep } from '../utils/sound';
import { ProductThumbnail } from './ProductThumbnail';
import { StockStatusLabel } from './StockStatusLabel';

export interface StockMutationResult {
  ok: boolean;
  code?: 'NOT_FOUND' | 'INSUFFICIENT_STOCK';
  product?: Product;
  variant?: ProductVariant;
  transaction?: InventoryTransaction;
}

interface ScannerPosViewProps {
  products: Product[];
  variants: ProductVariant[];
  onMutateStock: (
    variantId: string,
    delta: number,
    reason: TransactionReason,
    options?: { silentToast?: boolean }
  ) => StockMutationResult;
}

type DeductionMode = 'QUICK' | 'CONFIRM';

interface ScanAlert {
  code: 'INSUFFICIENT_STOCK' | 'BARCODE_NOT_FOUND' | 'LOW_STOCK_WARNING';
  title: string;
  detail: string;
  variantId?: string;
}

interface QuickDeductionRecord {
  transactionId: string;
  variantId: string;
  productName: string;
  productImage?: string;
  variantLabel: string;
  barcodeValue: string;
  previousStock: number;
  newStock: number;
  undone: boolean;
  timestamp: string;
}

interface SessionFeedItem {
  id: string;
  time: string;
  label: string;
  sublabel: string;
  kind: 'DEDUCT' | 'UNDO' | 'ERROR';
  deltaText: string;
}

const UNKNOWN_TEST_BARCODE = '9990001112224';

export const ScannerPosView: React.FC<ScannerPosViewProps> = ({
  products,
  variants,
  onMutateStock,
}) => {
  const [mode, setMode] = useState<DeductionMode>('QUICK');
  const [manualInput, setManualInput] = useState('');
  const [torchOn, setTorchOn] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [flashState, setFlashState] = useState<'idle' | 'success' | 'warning' | 'error'>('idle');
  const [lastScannedCode, setLastScannedCode] = useState<string | null>(null);
  const [alert, setAlert] = useState<ScanAlert | null>(null);
  const [lastQuickDeduction, setLastQuickDeduction] = useState<QuickDeductionRecord | null>(null);
  const [pendingVariantId, setPendingVariantId] = useState<string | null>(null);
  const [pendingQty, setPendingQty] = useState<number>(1);
  const [feed, setFeed] = useState<SessionFeedItem[]>([]);

  const inputRef = useRef<HTMLInputElement>(null);
  const flashTimerRef = useRef<number | null>(null);

  const productById = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const variantByBarcode = useMemo(() => {
    const map = new Map<string, ProductVariant>();
    for (const v of variants) {
      map.set(v.barcode_value.trim().toUpperCase(), v);
    }
    return map;
  }, [variants]);

  const variantById = useMemo(() => {
    const map = new Map<string, ProductVariant>();
    for (const v of variants) map.set(v.id, v);
    return map;
  }, [variants]);

  useEffect(() => {
    inputRef.current?.focus();
    return () => {
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    };
  }, []);

  const triggerFlash = (state: 'success' | 'warning' | 'error') => {
    setFlashState(state);
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setFlashState('idle'), 520);
  };

  const pushFeed = (item: Omit<SessionFeedItem, 'id' | 'time'>) => {
    const now = new Date().toISOString();
    setFeed((prev) => [
      { ...item, id: `${now}_${Math.random().toString(36).slice(2, 7)}`, time: formatTimeShort(now) },
      ...prev.slice(0, 11),
    ]);
  };

  const handleScan = (rawCode: string) => {
    const cleaned = rawCode.trim();
    if (!cleaned) return;

    setLastScannedCode(cleaned);
    setManualInput('');
    setAlert(null);

    const matchedVariant = variantByBarcode.get(cleaned.toUpperCase());
    if (!matchedVariant) {
      triggerFlash('error');
      if (soundEnabled) playScanBeep('error');
      setAlert({
        code: 'BARCODE_NOT_FOUND',
        title: 'Unknown barcode scanned',
        detail: `No active variant matches "${cleaned}". Verify the label or add it under Create Product.`,
      });
      pushFeed({
        label: 'Unknown barcode',
        sublabel: cleaned,
        kind: 'ERROR',
        deltaText: 'Not found',
      });
      inputRef.current?.focus();
      return;
    }

    const matchedProduct = productById.get(matchedVariant.product_id);
    const productName = matchedProduct?.name ?? 'Unknown Product';

    if (mode === 'QUICK') {
      setPendingVariantId(null);
      if (matchedVariant.stock_quantity < 1) {
        triggerFlash('error');
        if (soundEnabled) playScanBeep('error');
        setAlert({
          code: 'INSUFFICIENT_STOCK',
          title: 'Insufficient stock (0 remaining)',
          detail: `${productName} — ${matchedVariant.label} cannot be deducted below 0.`,
          variantId: matchedVariant.id,
        });
        pushFeed({
          label: `${productName} (${matchedVariant.label})`,
          sublabel: matchedVariant.barcode_value,
          kind: 'ERROR',
          deltaText: 'Blocked (0)',
        });
        inputRef.current?.focus();
        return;
      }

      const res = onMutateStock(matchedVariant.id, -1, 'SALE', { silentToast: true });
      if (res.ok && res.transaction && res.variant) {
        const isLowOrOut = res.variant.stock_quantity <= res.variant.low_stock_threshold;
        triggerFlash(isLowOrOut ? 'warning' : 'success');
        if (soundEnabled) playScanBeep(isLowOrOut ? 'warning' : 'success');

        setLastQuickDeduction({
          transactionId: res.transaction.id,
          variantId: res.variant.id,
          productName,
          productImage: matchedProduct?.image_url,
          variantLabel: res.variant.label,
          barcodeValue: res.variant.barcode_value,
          previousStock: res.transaction.previous_stock,
          newStock: res.transaction.new_stock,
          undone: false,
          timestamp: res.transaction.created_at,
        });

        if (isLowOrOut) {
          setAlert({
            code: 'LOW_STOCK_WARNING',
            title:
              res.variant.stock_quantity === 0
                ? 'Item is now out of stock'
                : 'Low stock threshold reached',
            detail: `${productName} — ${res.variant.label} has ${res.variant.stock_quantity} remaining (alert ≤ ${res.variant.low_stock_threshold}).`,
            variantId: res.variant.id,
          });
        }

        pushFeed({
          label: `${productName} (${res.variant.label})`,
          sublabel: `${res.transaction.previous_stock} → ${res.transaction.new_stock} left`,
          kind: 'DEDUCT',
          deltaText: '−1',
        });
      }
      inputRef.current?.focus();
      return;
    }

    // CONFIRM & ADJUST mode
    setPendingVariantId(matchedVariant.id);
    setPendingQty(matchedVariant.stock_quantity > 0 ? 1 : 0);
    if (matchedVariant.stock_quantity <= 0) {
      triggerFlash('error');
      if (soundEnabled) playScanBeep('error');
      setAlert({
        code: 'INSUFFICIENT_STOCK',
        title: 'Insufficient stock (0 remaining)',
        detail: `${productName} — ${matchedVariant.label} has no units available to deduct.`,
        variantId: matchedVariant.id,
      });
    } else {
      triggerFlash('success');
      if (soundEnabled) playScanBeep('success');
    }
  };

  const handleConfirmDeduction = () => {
    if (!pendingVariantId) return;
    const variant = variantById.get(pendingVariantId);
    if (!variant) return;
    const product = productById.get(variant.product_id);
    const productName = product?.name ?? 'Product';

    if (pendingQty <= 0) {
      setAlert({
        code: 'INSUFFICIENT_STOCK',
        title: 'Select at least 1 unit',
        detail: 'Quantity to deduct must be greater than zero.',
        variantId: variant.id,
      });
      return;
    }

    if (pendingQty > variant.stock_quantity) {
      triggerFlash('error');
      if (soundEnabled) playScanBeep('error');
      setAlert({
        code: 'INSUFFICIENT_STOCK',
        title: `Insufficient stock (${variant.stock_quantity} available)`,
        detail: `Cannot deduct ${pendingQty} units from ${productName} — ${variant.label}. Stock cannot drop below 0.`,
        variantId: variant.id,
      });
      return;
    }

    const res = onMutateStock(variant.id, -pendingQty, 'SALE', { silentToast: true });
    if (res.ok && res.transaction && res.variant) {
      const isLow = res.variant.stock_quantity <= res.variant.low_stock_threshold;
      triggerFlash(isLow ? 'warning' : 'success');
      if (soundEnabled) playScanBeep(isLow ? 'warning' : 'success');

      setAlert(
        isLow
          ? {
              code: 'LOW_STOCK_WARNING',
              title:
                res.variant.stock_quantity === 0
                  ? 'Item is now out of stock'
                  : 'Low stock threshold reached',
              detail: `${productName} — ${res.variant.label} has ${res.variant.stock_quantity} left (alert ≤ ${res.variant.low_stock_threshold}).`,
              variantId: res.variant.id,
            }
          : null
      );

      setLastQuickDeduction({
        transactionId: res.transaction.id,
        variantId: res.variant.id,
        productName,
        productImage: product?.image_url,
        variantLabel: res.variant.label,
        barcodeValue: res.variant.barcode_value,
        previousStock: res.transaction.previous_stock,
        newStock: res.transaction.new_stock,
        undone: false,
        timestamp: res.transaction.created_at,
      });

      pushFeed({
        label: `${productName} (${res.variant.label})`,
        sublabel: `${res.transaction.previous_stock} → ${res.transaction.new_stock} left`,
        kind: 'DEDUCT',
        deltaText: `−${pendingQty}`,
      });

      setPendingVariantId(null);
      setPendingQty(1);
      inputRef.current?.focus();
    }
  };

  const handleUndoLast = () => {
    if (!lastQuickDeduction || lastQuickDeduction.undone) return;
    const restoredAmount = lastQuickDeduction.previousStock - lastQuickDeduction.newStock;
    if (restoredAmount <= 0) return;

    const res = onMutateStock(lastQuickDeduction.variantId, restoredAmount, 'RETURN', {
      silentToast: true,
    });
    if (res.ok && res.variant) {
      setLastQuickDeduction((prev) => (prev ? { ...prev, undone: true } : null));
      setAlert(null);
      if (soundEnabled) playScanBeep('success');
      pushFeed({
        label: `Undid: ${lastQuickDeduction.productName}`,
        sublabel: `Restored to ${res.variant.stock_quantity}`,
        kind: 'UNDO',
        deltaText: `+${restoredAmount}`,
      });
    }
  };

  const handleQuickRestock = (variantId: string) => {
    const res = onMutateStock(variantId, 10, 'RESTOCK', { silentToast: true });
    if (res.ok && res.variant) {
      setAlert(null);
      if (soundEnabled) playScanBeep('success');
      pushFeed({
        label: `Restocked ${res.product?.name ?? ''}`,
        sublabel: `${res.variant.label} → ${res.variant.stock_quantity}`,
        kind: 'UNDO',
        deltaText: '+10',
      });
      if (pendingVariantId === variantId) {
        setPendingQty(1);
      }
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleScan(manualInput);
  };

  // Curated quick-simulate buttons (real in-stock, low-stock, newest, plus edge cases)
  const simulateVariants = useMemo(() => {
    const inStock = variants.filter((v) => v.stock_quantity > v.low_stock_threshold);
    const lowStock = variants.filter(
      (v) => v.stock_quantity > 0 && v.stock_quantity <= v.low_stock_threshold
    );
    const ordered: ProductVariant[] = [];
    const seen = new Set<string>();
    const add = (v?: ProductVariant) => {
      if (v && !seen.has(v.id)) {
        seen.add(v.id);
        ordered.push(v);
      }
    };
    add(inStock[0]);
    add(inStock[1]);
    add(lowStock[0]);
    add(lowStock[1]);
    add(inStock[2]);
    // Always surface the most recently added variant if the user just created one
    const latest = [...variants].sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
    add(latest);
    return ordered.slice(0, 6);
  }, [variants]);

  const outOfStockVariant = useMemo(
    () => variants.find((v) => v.stock_quantity <= 0),
    [variants]
  );

  const pendingVariant = pendingVariantId ? variantById.get(pendingVariantId) : undefined;
  const pendingProduct = pendingVariant ? productById.get(pendingVariant.product_id) : undefined;

  const viewfinderRing =
    flashState === 'success'
      ? 'ring-4 ring-emerald-500/70'
      : flashState === 'warning'
        ? 'ring-4 ring-amber-400/80'
        : flashState === 'error'
          ? 'ring-4 ring-red-500/80'
          : 'ring-1 ring-slate-800';

  return (
    <div className="space-y-6">
      {/* Page header + Mode toggle */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Barcode Scanner &amp; POS
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Use a USB barcode scanner, paste any generated barcode, or trigger a simulated scan below.
          </p>
        </div>

        <div
          className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 p-1"
          role="group"
          aria-label="Deduction mode"
        >
          <button
            type="button"
            onClick={() => {
              setMode('QUICK');
              setPendingVariantId(null);
              inputRef.current?.focus();
            }}
            className={`rounded px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'QUICK'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            Quick-Deduct (1 scan = −1)
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('CONFIRM');
              inputRef.current?.focus();
            }}
            className={`rounded px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'CONFIRM'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            Confirm &amp; Adjust
          </button>
        </div>
      </div>

      {/* 2-column balanced workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Viewfinder + Input + Simulate */}
        <div className="lg:col-span-6 flex flex-col gap-5">
          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            {/* Simulated optical viewfinder */}
            <div
              className={`relative h-56 overflow-hidden transition-shadow duration-150 ${viewfinderRing} ${
                torchOn
                  ? 'bg-gradient-to-b from-slate-700 via-slate-800 to-slate-900'
                  : 'bg-gradient-to-b from-slate-900 via-slate-950 to-slate-900'
              }`}
            >
              {/* Subtle torch beam illumination */}
              {torchOn && (
                <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(255,255,255,0.22),transparent_65%)]" />
              )}

              {/* Flash overlay */}
              {flashState !== 'idle' && (
                <div
                  className={`pointer-events-none absolute inset-0 transition-opacity duration-200 ${
                    flashState === 'success'
                      ? 'bg-emerald-500/20'
                      : flashState === 'warning'
                        ? 'bg-amber-400/25'
                        : 'bg-red-500/25'
                  }`}
                />
              )}

              {/* Top viewfinder controls */}
              <div className="relative z-10 flex items-center justify-between px-4 py-3 text-xs text-slate-300">
                <span className="font-mono tracking-wide">
                  {lastScannedCode ? `Last: ${lastScannedCode}` : 'Optical Scanner Ready'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSoundEnabled((s) => !s)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-white/10 text-white hover:bg-white/20 transition-colors"
                    aria-label={soundEnabled ? 'Mute scanner beep' : 'Unmute scanner beep'}
                    title={soundEnabled ? 'Sound on' : 'Sound muted'}
                  >
                    {soundEnabled ? (
                      <Volume2 className="h-4 w-4" />
                    ) : (
                      <VolumeX className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTorchOn((t) => !t)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
                      torchOn
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-white/10 text-white hover:bg-white/20'
                    }`}
                    aria-pressed={torchOn}
                  >
                    {torchOn ? (
                      <>
                        <Flashlight className="h-3.5 w-3.5" />
                        Torch On
                      </>
                    ) : (
                      <>
                        <FlashlightOff className="h-3.5 w-3.5" />
                        Torch
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Center target reticle + sweep line */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-10">
                <div className="relative h-28 w-full max-w-xs">
                  {/* Corner brackets */}
                  <span className="absolute left-0 top-0 h-5 w-5 border-l-2 border-t-2 border-emerald-400 rounded-tl-sm" />
                  <span className="absolute right-0 top-0 h-5 w-5 border-r-2 border-t-2 border-emerald-400 rounded-tr-sm" />
                  <span className="absolute left-0 bottom-0 h-5 w-5 border-l-2 border-b-2 border-emerald-400 rounded-bl-sm" />
                  <span className="absolute right-0 bottom-0 h-5 w-5 border-r-2 border-b-2 border-emerald-400 rounded-br-sm" />

                  {/* Animated scan line (compositor transform only) */}
                  <div className="absolute inset-x-2 inset-y-2 overflow-hidden">
                    <div className="h-full w-full animate-scanline">
                      <div className="h-0.5 w-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]" />
                    </div>
                  </div>
                </div>
              </div>

              <div className="pointer-events-none absolute inset-x-0 bottom-3 text-center">
                <p className="text-xs text-slate-300">
                  Align EAN-13 or Code 128 label within frame
                </p>
              </div>
            </div>

            {/* Auto-focused manual / USB scanner input */}
            <form onSubmit={handleFormSubmit} className="p-4 border-t border-slate-200 flex gap-2.5">
              <div className="relative flex-1">
                <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  ref={inputRef}
                  type="text"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  placeholder="Scan barcode or type value, press Enter…"
                  aria-label="Barcode input"
                  className="w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 py-2.5 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
                />
              </div>
              <button
                type="submit"
                className="rounded-md bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
              >
                Scan
              </button>
            </form>
          </div>

          {/* Quick-Simulate Scan Buttons */}
          <div className="rounded-lg border border-slate-200 bg-white p-5 flex-1">
            <h2 className="text-sm font-semibold text-slate-900">Quick-Simulate Scans</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Click any barcode below to test counter scans without a handheld reader.
            </p>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {simulateVariants.map((variant) => {
                const product = productById.get(variant.product_id);
                const status = getStockStatus(variant);
                const tint =
                  status === 'LOW_STOCK'
                    ? 'border-amber-200 bg-amber-50/50 hover:bg-amber-50'
                    : status === 'OUT_OF_STOCK'
                      ? 'border-red-200 bg-red-50/50 hover:bg-red-50'
                      : 'border-slate-200 bg-white hover:border-emerald-500 hover:bg-[#F0FDF4]/60';

                return (
                  <button
                    key={variant.id}
                    type="button"
                    onClick={() => handleScan(variant.barcode_value)}
                    className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2.5 text-left transition-colors ${tint}`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900">
                        {product?.name ?? 'Product'}
                      </p>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-slate-600 tabular-nums">
                        {variant.label} · {variant.barcode_value}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 font-mono text-xs font-semibold tabular-nums ${
                        status === 'OUT_OF_STOCK'
                          ? 'text-red-700'
                          : status === 'LOW_STOCK'
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                      }`}
                    >
                      {variant.stock_quantity} left
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 pt-4 border-t border-slate-200">
              <p className="text-xs font-medium text-slate-500 mb-2">Edge-case tests</p>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => handleScan(UNKNOWN_TEST_BARCODE)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  <XCircle className="h-3.5 w-3.5 text-slate-500" />
                  Unknown Barcode ({UNKNOWN_TEST_BARCODE})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (outOfStockVariant) {
                      handleScan(outOfStockVariant.barcode_value);
                    } else {
                      setAlert({
                        code: 'INSUFFICIENT_STOCK',
                        title: 'No zero-stock items right now',
                        detail: 'Deduct an item down to 0 or reset demo data to test Out of Stock.',
                      });
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50/70 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-100/70 transition-colors whitespace-nowrap"
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Out of Stock
                  {outOfStockVariant ? ` (${outOfStockVariant.sku})` : ''}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Active Action Card + Alerts + Session Feed */}
        <div className="lg:col-span-6 flex flex-col gap-5">
          {/* Alert Banner */}
          {alert && (
            <div
              role="alert"
              className={`rounded-lg border px-4 py-3.5 flex items-start justify-between gap-3 ${
                alert.code === 'LOW_STOCK_WARNING'
                  ? 'border-amber-300 bg-amber-50 text-amber-950'
                  : 'border-red-300 bg-red-50 text-red-950'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {alert.code === 'LOW_STOCK_WARNING' ? (
                  <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p className="font-mono text-[11px] font-semibold tracking-wide">
                    {alert.code}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold">{alert.title}</p>
                  <p className="mt-0.5 text-xs opacity-90">{alert.detail}</p>
                </div>
              </div>
              {alert.variantId && alert.code === 'INSUFFICIENT_STOCK' && (
                <button
                  type="button"
                  onClick={() => handleQuickRestock(alert.variantId!)}
                  className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-white px-2.5 py-1.5 text-xs font-medium text-red-800 hover:bg-red-50 whitespace-nowrap shrink-0"
                >
                  <PackagePlus className="h-3.5 w-3.5" />
                  Restock +10
                </button>
              )}
            </div>
          )}

          {/* Confirm & Adjust active card */}
          {mode === 'CONFIRM' && pendingVariant ? (
            <div className="rounded-lg border border-emerald-300 bg-white p-6 space-y-5">
              <div className="flex items-start gap-4">
                <ProductThumbnail
                  src={pendingProduct?.image_url}
                  alt={pendingProduct?.name ?? pendingVariant.label}
                  size="lg"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-emerald-700">Scanned item ready</p>
                  <h2 className="mt-0.5 text-lg font-bold text-slate-900 truncate">
                    {pendingProduct?.name ?? 'Product'}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600 font-mono tabular-nums">
                    {pendingVariant.label} · {pendingVariant.sku} · {pendingVariant.barcode_value}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-base font-bold text-slate-900 tabular-nums font-display">
                    {formatRupees(pendingVariant.price_rupees)}
                  </p>
                  <div className="mt-1">
                    <StockStatusLabel status={getStockStatus(pendingVariant)} />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 rounded-md bg-slate-50 border border-slate-200 px-4 py-3.5">
                <div>
                  <p className="text-xs text-slate-500">Current Live Stock</p>
                  <p className="mt-0.5 font-mono text-xl font-bold text-slate-900 tabular-nums">
                    {pendingVariant.stock_quantity} units
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">After Deduction</p>
                  <p
                    className={`mt-0.5 font-mono text-xl font-bold tabular-nums ${
                      pendingVariant.stock_quantity - pendingQty < 0
                        ? 'text-red-600'
                        : pendingVariant.stock_quantity - pendingQty <=
                            pendingVariant.low_stock_threshold
                          ? 'text-amber-600'
                          : 'text-emerald-700'
                    }`}
                  >
                    {pendingVariant.stock_quantity - pendingQty} units
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <span className="text-sm font-medium text-slate-700">Quantity to deduct</span>
                <div className="inline-flex items-center rounded-md border border-slate-300 bg-white">
                  <button
                    type="button"
                    onClick={() => setPendingQty((q) => Math.max(1, q - 1))}
                    disabled={pendingQty <= 1}
                    className="flex h-11 w-11 items-center justify-center text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <input
                    type="number"
                    min={1}
                    value={pendingQty}
                    onChange={(e) => setPendingQty(Math.max(0, parseInt(e.target.value, 10) || 0))}
                    className="w-16 text-center font-mono text-base font-semibold tabular-nums text-slate-900 focus:outline-none"
                    aria-label="Quantity to deduct"
                  />
                  <button
                    type="button"
                    onClick={() => setPendingQty((q) => q + 1)}
                    className="flex h-11 w-11 items-center justify-center text-slate-700 hover:bg-slate-50"
                    aria-label="Increase quantity"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setPendingVariantId(null);
                    setAlert(null);
                    inputRef.current?.focus();
                  }}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeduction}
                  className="rounded-md bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 transition-colors whitespace-nowrap"
                >
                  Confirm Stock Deduction (−{pendingQty})
                </button>
              </div>
            </div>
          ) : lastQuickDeduction ? (
            <div
              className={`rounded-lg border p-5 transition-colors ${
                lastQuickDeduction.undone
                  ? 'border-slate-200 bg-slate-50/80'
                  : 'border-emerald-200 bg-[#F0FDF4]'
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  <ProductThumbnail
                    src={lastQuickDeduction.productImage}
                    alt={lastQuickDeduction.productName}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-800">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      {lastQuickDeduction.undone ? 'Deduction undone' : 'Stock updated'}
                    </div>
                    <p className="mt-1 text-base font-bold text-slate-900 truncate font-display">
                      {lastQuickDeduction.productName}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600 font-mono tabular-nums">
                      {lastQuickDeduction.variantLabel} · {lastQuickDeduction.barcodeValue}
                    </p>
                    <p className="mt-2 font-mono text-sm font-semibold tabular-nums text-slate-900">
                      {lastQuickDeduction.previousStock} → {lastQuickDeduction.newStock} remaining
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleUndoLast}
                  disabled={lastQuickDeduction.undone}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  {lastQuickDeduction.undone ? 'Undone' : 'Undo'}
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
              <ScanBarcode className="mx-auto h-7 w-7 text-slate-400" strokeWidth={1.6} />
              <p className="mt-2.5 text-sm font-semibold text-slate-900">Waiting for next scan</p>
              <p className="mt-1 text-xs text-slate-600 max-w-sm mx-auto">
                {mode === 'QUICK'
                  ? 'Every valid scan immediately deducts 1 unit from live stock with an instant undo option.'
                  : 'Scan any item to review live stock and choose a custom deduction quantity before confirming.'}
              </p>
            </div>
          )}

          {/* Session Scan Feed */}
          <div className="rounded-lg border border-slate-200 bg-white flex-1 overflow-hidden flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900">Session Scan Feed</h2>
              <span className="text-xs text-slate-500 tabular-nums">
                {feed.length} {feed.length === 1 ? 'event' : 'events'}
              </span>
            </div>
            {feed.length === 0 ? (
              <div className="flex-1 flex items-center justify-center px-5 py-10 text-xs text-slate-500">
                Scans performed in this session will appear here in real time.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 overflow-y-auto max-h-72">
                {feed.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-center justify-between gap-3 px-5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900">{entry.label}</p>
                      <p className="truncate text-slate-500 font-mono text-[11px] tabular-nums">
                        {entry.time} · {entry.sublabel}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 font-mono font-semibold tabular-nums ${
                        entry.kind === 'DEDUCT'
                          ? 'text-red-600'
                          : entry.kind === 'UNDO'
                            ? 'text-emerald-700'
                            : 'text-slate-600'
                      }`}
                    >
                      {entry.deltaText}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
