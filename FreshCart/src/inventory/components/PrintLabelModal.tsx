import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Minus, Plus, Printer, X } from 'lucide-react';
import { errorMessage } from '../api';
import { loadFssai, saveBatch, saveFssai } from '../repackApi';
import { PackDetails, PrintableLabelItem } from '../types/inventory';
import { buildThermalStickerSvg } from '../utils/barcode';
import { triggerFileDownload } from '../utils/format';
import { addDays } from '../utils/repack';
import { BarcodeLabel } from './BarcodeLabel';
import { Sticker } from './PackSticker';
import { today } from './purchases/draft';
import { INPUT, LABEL } from './team/styles';

const MAX_COPIES = 500;

interface PrintLabelModalProps {
  items: PrintableLabelItem[];
  onClose: () => void;
  onPrint: (expandedItems: PrintableLabelItem[]) => void;
}

export const PrintLabelModal: React.FC<PrintLabelModalProps> = ({ items, onClose, onPrint }) => {
  // Stickers for a repacked lot: as many as there are packs, with details that are already saved.
  const pack = items[0].pack;
  const [copies, setCopies] = useState(() => items.map((item) => String(item.copies ?? 1)));
  const [isCarton, setIsCarton] = useState(!!items[0].isCarton);
  const [showDetails, setShowDetails] = useState(
    () => !!pack || items.every(({ variant }) => !!variant.bulk_variant_id)
  );
  // Different items may stay good for a different time; then no date is filled in.
  const { shelf_life_days: days } = items[0].variant;
  const shelfLife = items.every(({ variant }) => variant.shelf_life_days === days) ? days : null;
  const [details, setDetails] = useState<PackDetails>(() => {
    const packedOn = pack?.packedOn ?? today();
    return {
      batchNumber: pack?.batchNumber ?? '',
      packedOn,
      expiresOn: pack ? pack.expiresOn : shelfLife ? addDays(packedOn, shelfLife) : '',
      fssai: '',
    };
  });
  // null until it has loaded.
  const [savedFssai, setSavedFssai] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const savingRef = useRef(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!showDetails) return;
    let cancelled = false;
    loadFssai().then(
      (number) => {
        if (cancelled) return;
        setSavedFssai(number ?? '');
        // Keeps what was typed while it was loading.
        setDetails((prev) => ({ ...prev, fssai: prev.fssai || (number ?? '') }));
      },
      // It can still be typed.
      () => {}
    );
    return () => {
      cancelled = true;
    };
  }, [showDetails]);

  const isSingle = items.length === 1;
  const hasOwnCopies = items.some((item) => item.copies);
  const totalStickers = copies.reduce((sum, text) => sum + Number(text), 0);
  const isPlain = !showDetails && !isCarton;
  const shown = items.map((item) => ({
    ...item,
    isCarton,
    details: showDetails ? details : undefined,
  }));

  const changeDetail = (patch: Partial<PackDetails>) => {
    setDetails((prev) => ({ ...prev, ...patch }));
    setProblem('');
  };

  const setCommonCopies = (count: number) => setCopies(items.map(() => String(count)));

  const handlePrintClick = async () => {
    if (savingRef.current) return;
    if (totalStickers === 0) return setProblem('Enter how many stickers to print.');
    if (showDetails) {
      if (details.fssai && !/^\d{14}$/.test(details.fssai))
        return setProblem('An FSSAI license number has 14 digits.');
      if (!details.packedOn) return setProblem('Enter the packing date.');
      if (details.expiresOn && details.expiresOn <= details.packedOn)
        return setProblem('The best-before date must be after the packing date.');
      savingRef.current = true;
      setSaving(true);
      try {
        // For next time.
        if (details.fssai && details.fssai !== savedFssai) {
          await saveFssai(details.fssai);
          setSavedFssai(details.fssai);
        }
        if (!pack && details.batchNumber.trim())
          await saveBatch(
            items.map(({ variant }) => variant.id),
            details.batchNumber.trim(),
            details.packedOn,
            details.expiresOn
          );
      } catch (error) {
        return setProblem(errorMessage(error));
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    }
    onPrint(shown.flatMap((item, index) => Array(Number(copies[index])).fill(item)));
  };

  const handleDownloadSvg = (item: PrintableLabelItem) => {
    const svg = buildThermalStickerSvg({
      productName: item.productName,
      weightLabel: item.variant.label,
      sku: item.variant.sku,
      priceRupees: item.variant.price_rupees,
      barcodeValue: item.variant.barcode_value,
      barcodeFormat: item.variant.barcode_format,
    });
    const safeFile = item.variant.sku.toLowerCase().replace(/[^a-z0-9-_]/g, '_');
    triggerFileDownload(svg, `${safeFile}_label_2x1.svg`, 'image/svg+xml;charset=utf-8');
  };

  const handleCopyBarcode = async (variantId: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(variantId);
      setTimeout(() => setCopiedId((prev) => (prev === variantId ? null : prev)), 1500);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-label-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="print-label-modal-title" className="text-lg font-bold text-slate-900">
              {pack
                ? 'Print Pack Stickers'
                : isSingle
                  ? 'Print Thermal Label'
                  : `Print ${items.length} Selected Labels`}
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">
              {isCarton
                ? '3 × 2 inch carton sticker'
                : showDetails
                  ? '2 × 1.5 inch pack sticker'
                  : 'Standard 2 × 1 inch direct-thermal sticker layout'}{' '}
              · {totalStickers} total {totalStickers === 1 ? 'label' : 'labels'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            aria-label="Close label preview"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="no-scrollbar flex-1 overflow-y-auto bg-slate-50/80 px-4 py-5 sm:px-6">
          <div className="mb-5 space-y-3">
            {isSingle && items[0].variant.carton_barcode && (
              <div role="group" aria-label="Sticker for" className="grid grid-cols-2 gap-2">
                {[false, true].map((carton) => (
                  <button
                    key={String(carton)}
                    type="button"
                    aria-pressed={isCarton === carton}
                    onClick={() => setIsCarton(carton)}
                    className={`min-h-10 rounded-lg border px-3 text-sm font-medium transition-colors ${
                      isCarton === carton
                        ? 'border-[#15803D] bg-[#F0FDF4] text-[#14532D]'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {carton ? `Carton of ${items[0].variant.carton_quantity}` : 'One pack'}
                  </button>
                ))}
              </div>
            )}
            <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800">
              <input
                type="checkbox"
                checked={showDetails}
                disabled={saving}
                onChange={(e) => {
                  setShowDetails(e.target.checked);
                  setProblem('');
                }}
                className="h-4 w-4 accent-[#15803D]"
              />
              Print the packing details (batch, dates and FSSAI number)
            </label>
            {showDetails && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {pack ? (
                  <p className="self-center text-xs leading-relaxed text-slate-600 sm:col-span-2">
                    The batch and dates come from the lot you packed.
                  </p>
                ) : (
                  <>
                    <label className={LABEL}>
                      Batch number
                      <input
                        type="text"
                        autoComplete="off"
                        maxLength={30}
                        placeholder="Optional"
                        disabled={saving}
                        value={details.batchNumber}
                        onChange={(e) => changeDetail({ batchNumber: e.target.value })}
                        className={`${INPUT} font-normal`}
                      />
                    </label>
                    <label className={LABEL}>
                      Packed on
                      <input
                        type="date"
                        max={today()}
                        disabled={saving}
                        value={details.packedOn}
                        onChange={(e) => {
                          changeDetail({
                            packedOn: e.target.value,
                            ...(shelfLife && e.target.value
                              ? { expiresOn: addDays(e.target.value, shelfLife) }
                              : {}),
                          });
                        }}
                        className={`${INPUT} font-normal`}
                      />
                    </label>
                    <label className={LABEL}>
                      Best before
                      <input
                        type="date"
                        min={details.packedOn}
                        disabled={saving}
                        value={details.expiresOn}
                        onChange={(e) => changeDetail({ expiresOn: e.target.value })}
                        className={`${INPUT} font-normal`}
                      />
                    </label>
                  </>
                )}
                <label className={LABEL}>
                  FSSAI license number
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="14 digits, saved for next time"
                    disabled={saving}
                    value={details.fssai}
                    onChange={(e) =>
                      /^\d{0,14}$/.test(e.target.value) && changeDetail({ fssai: e.target.value })
                    }
                    className={`${INPUT} font-normal tabular-nums`}
                  />
                </label>
              </div>
            )}
          </div>
          <div className={isSingle ? 'mx-auto max-w-sm' : 'grid grid-cols-1 sm:grid-cols-2 gap-4'}>
            {shown.map((item, index) => (
              <div key={item.variant.id} className="min-w-0 space-y-2">
                <div className="rounded-lg border border-dashed border-slate-300 bg-slate-100/70 p-3">
                  {isPlain ? (
                    <BarcodeLabel
                      mode="sticker"
                      productName={item.productName}
                      weightLabel={item.variant.label}
                      sku={item.variant.sku}
                      priceRupees={item.variant.price_rupees}
                      barcodeValue={item.variant.barcode_value}
                      barcodeFormat={item.variant.barcode_format}
                    />
                  ) : (
                    // A little larger than it is printed.
                    <div
                      className={`mx-auto border border-slate-300 [zoom:1.2] ${isCarton ? 'h-[2in] w-[3in]' : 'h-[1.5in] w-[2in]'}`}
                    >
                      <Sticker item={item} />
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 px-1 text-xs text-slate-600">
                  <span className="font-mono tabular-nums truncate">
                    {isCarton
                      ? item.variant.carton_barcode
                      : `${item.variant.barcode_format} · ${item.variant.barcode_value}`}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyBarcode(
                          item.variant.id,
                          (isCarton && item.variant.carton_barcode) || item.variant.barcode_value
                        )
                      }
                      className="inline-flex items-center gap-1 text-slate-700 hover:text-emerald-700 font-medium whitespace-nowrap"
                    >
                      {copiedId === item.variant.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                    {isPlain && (
                      <button
                        type="button"
                        onClick={() => handleDownloadSvg(item)}
                        className="inline-flex items-center gap-1 text-slate-700 hover:text-emerald-700 font-medium whitespace-nowrap"
                      >
                        <Download className="h-3.5 w-3.5" />
                        SVG
                      </button>
                    )}
                  </div>
                </div>
                {hasOwnCopies && (
                  <label className="flex items-center justify-between gap-3 px-1 text-sm font-medium text-slate-700">
                    <span className="min-w-0 break-words">Stickers for {item.variant.label}</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      disabled={saving}
                      value={copies[index]}
                      onChange={(e) => {
                        const text = e.target.value;
                        if (!/^\d{0,3}$/.test(text) || Number(text) > MAX_COPIES) return;
                        setCopies((prev) => prev.map((old, at) => (at === index ? text : old)));
                        setProblem('');
                      }}
                      className="h-10 w-20 rounded-lg border border-slate-300 bg-white px-2 text-center font-mono tabular-nums focus:border-[#15803D] focus:outline-none focus:ring-4 focus:ring-[#16A34A]/15"
                    />
                  </label>
                )}
              </div>
            ))}
          </div>
        </div>

        {problem && (
          <p
            role="alert"
            className="border-t border-red-200 bg-red-50 px-6 py-2.5 text-sm text-red-800"
          >
            {problem}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 bg-white px-4 py-4 sm:px-6">
          <div className={hasOwnCopies ? 'hidden' : 'flex items-center gap-3'}>
            <span className="text-sm font-medium text-slate-700">Copies per variant</span>
            <div className="inline-flex items-center rounded-md border border-slate-300 bg-white">
              <button
                type="button"
                onClick={() => setCommonCopies(Math.max(1, Number(copies[0]) - 1))}
                className="flex h-9 w-9 items-center justify-center text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                disabled={saving || Number(copies[0]) <= 1}
                aria-label="Decrease copies"
              >
                <Minus className="h-4 w-4" />
              </button>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                aria-label="Copies per variant"
                disabled={saving}
                value={copies[0]}
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  const text = e.target.value;
                  if (!/^\d{0,3}$/.test(text) || Number(text) > MAX_COPIES) return;
                  setCopies(items.map(() => text));
                  setProblem('');
                }}
                className="w-12 bg-transparent text-center font-mono text-sm font-medium tabular-nums text-slate-900 focus:bg-[#F0FDF4] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setCommonCopies(Math.min(MAX_COPIES, Number(copies[0]) + 1))}
                className="flex h-9 w-9 items-center justify-center text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                disabled={saving || Number(copies[0]) >= MAX_COPIES}
                aria-label="Increase copies"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="ml-auto flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              Close
            </button>
            {isSingle && isPlain && (
              <button
                type="button"
                onClick={() => handleDownloadSvg(items[0])}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4" />
                Export SVG
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => void handlePrintClick()}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <Printer className="h-4 w-4" />
              Print {totalStickers === 1 ? 'Label' : `${totalStickers} Labels`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
