import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, Minus, Plus, Printer, X } from 'lucide-react';
import { PrintableLabelItem } from '../types/inventory';
import { buildThermalStickerSvg } from '../utils/barcode';
import { triggerFileDownload } from '../utils/format';
import { BarcodeLabel } from './BarcodeLabel';

interface PrintLabelModalProps {
  items: PrintableLabelItem[];
  onClose: () => void;
  onPrint: (expandedItems: PrintableLabelItem[]) => void;
}

export const PrintLabelModal: React.FC<PrintLabelModalProps> = ({ items, onClose, onPrint }) => {
  const [copiesPerItem, setCopiesPerItem] = useState(1);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (items.length === 0) return null;

  const isSingle = items.length === 1;
  const totalStickers = items.length * copiesPerItem;

  const handlePrintClick = () => {
    const expanded: PrintableLabelItem[] = [];
    for (const item of items) {
      for (let i = 0; i < copiesPerItem; i++) {
        expanded.push(item);
      }
    }
    onPrint(expanded);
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
              {isSingle ? 'Print Thermal Label' : `Print ${items.length} Selected Labels`}
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Standard 2 × 1 inch direct-thermal sticker layout · {totalStickers} total{' '}
              {totalStickers === 1 ? 'label' : 'labels'}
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

        <div className="flex-1 overflow-y-auto bg-slate-50/80 px-6 py-6">
          <div className={isSingle ? 'mx-auto max-w-sm' : 'grid grid-cols-1 sm:grid-cols-2 gap-4'}>
            {items.map((item) => (
              <div key={item.variant.id} className="space-y-2">
                <div className="rounded-lg border border-dashed border-slate-300 bg-slate-100/70 p-3">
                  <BarcodeLabel
                    mode="sticker"
                    productName={item.productName}
                    weightLabel={item.variant.label}
                    sku={item.variant.sku}
                    priceRupees={item.variant.price_rupees}
                    barcodeValue={item.variant.barcode_value}
                    barcodeFormat={item.variant.barcode_format}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 px-1 text-xs text-slate-600">
                  <span className="font-mono tabular-nums truncate">
                    {item.variant.barcode_format} · {item.variant.barcode_value}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopyBarcode(item.variant.id, item.variant.barcode_value)}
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
                    <button
                      type="button"
                      onClick={() => handleDownloadSvg(item)}
                      className="inline-flex items-center gap-1 text-slate-700 hover:text-emerald-700 font-medium whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" />
                      SVG
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 bg-white px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-slate-700">Copies per variant</span>
            <div className="inline-flex items-center rounded-md border border-slate-300 bg-white">
              <button
                type="button"
                onClick={() => setCopiesPerItem((c) => Math.max(1, c - 1))}
                className="flex h-9 w-9 items-center justify-center text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                disabled={copiesPerItem <= 1}
                aria-label="Decrease copies"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-10 text-center font-mono text-sm font-medium tabular-nums text-slate-900">
                {copiesPerItem}
              </span>
              <button
                type="button"
                onClick={() => setCopiesPerItem((c) => Math.min(24, c + 1))}
                className="flex h-9 w-9 items-center justify-center text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                disabled={copiesPerItem >= 24}
                aria-label="Increase copies"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              Close
            </button>
            {isSingle && (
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
              onClick={handlePrintClick}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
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
