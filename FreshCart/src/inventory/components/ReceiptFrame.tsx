import React, { useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';

import { ShopReceiptDetails } from '../types/inventory';
import { billCode } from '../utils/billCode';
import { qrPath } from '../utils/qr';
import './receipt.css';

/** The dashed line above each part of a receipt. */
export const LINE = 'border-t border-dashed border-slate-400';
const PX_PER_MM = 96 / 25.4;

/** Prints on 80 mm paper exactly as long as the receipt, so no paper is wasted. */
function printReceipt(receipt: HTMLElement) {
  const style = document.createElement('style');
  const length = Math.ceil(receipt.offsetHeight / PX_PER_MM) + 6;
  style.textContent = `@media print { @page { size: 80mm ${length}mm; margin: 0; } }`;
  document.head.appendChild(style);
  window.addEventListener('afterprint', () => style.remove(), { once: true });
  window.print();
}

interface ReceiptFrameProps {
  billNumber: string;
  /** Opens the print window straight away. */
  printNow?: boolean;
  /** The bill is still loading, so it cannot be printed yet. */
  loading?: boolean;
  /** Something the shop must know before it prints. */
  problem?: string;
  /** More buttons next to Print. */
  actions?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}

/** A receipt on the screen, with a button that prints it. */
export const ReceiptFrame: React.FC<ReceiptFrameProps> = ({
  billNumber,
  printNow = false,
  loading = false,
  problem,
  actions,
  onClose,
  children,
}) => {
  const receiptRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Closes only the receipt, not the page under it.
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [onClose]);

  useEffect(() => {
    if (!printNow) return;
    // After the receipt is on the screen.
    const timer = window.setTimeout(
      () => receiptRef.current && printReceipt(receiptRef.current),
      300
    );
    return () => window.clearTimeout(timer);
  }, [printNow]);

  // Outside the page, so that printing can hide the page and keep the receipt.
  return createPortal(
    <div
      className="inventory-app receipt-drawer fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bill-receipt-title"
      onClick={onClose}
    >
      <aside
        className="flex max-h-[92vh] w-full max-w-[21rem] flex-col overflow-hidden rounded-xl bg-white shadow-xl print:max-h-none print:rounded-none print:shadow-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="no-print flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div>
            <h2 id="bill-receipt-title" className="text-[13px] font-semibold text-slate-900">
              Thermal Receipt Preview
            </h2>
            <p className="text-[11px] text-slate-500">{billNumber} · 80mm POS format</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto bg-slate-100 p-3 print:bg-white print:p-0">
          <div
            ref={receiptRef}
            className="thermal-receipt mx-auto w-full max-w-[80mm] space-y-2.5 rounded border border-slate-200 bg-white px-4 py-5 font-mono text-[10px] leading-[1.45] text-slate-700 print:rounded-none print:border-0 print:py-2"
          >
            {children}
          </div>
        </div>

        <div className="no-print border-t border-slate-200 p-2.5">
          {problem && (
            <p role="alert" className="mb-2 text-xs text-red-700">
              {problem}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              autoFocus
              disabled={loading}
              onClick={() => receiptRef.current && printReceipt(receiptRef.current)}
              className="flex flex-1 items-center justify-center gap-2 rounded-md bg-[#15803D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-60"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              Print Receipt
            </button>
            {actions}
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Done
            </button>
          </div>
        </div>
      </aside>
    </div>,
    document.body
  );
};

export const ReceiptShop: React.FC<{ name: string; shop: ShopReceiptDetails | null }> = ({
  name: shopName,
  shop,
}) => (
  <div className="text-center">
    <p className="font-display text-[15px] font-bold leading-tight text-slate-900">{shopName}</p>
    {shop?.address && (
      <p className="mt-1 whitespace-pre-line break-words">
        {[shop.address, shop.district]
          .filter((part, i) => part && (i === 0 || !shop.address?.includes(part)))
          .join(', ')}
      </p>
    )}
    {shop?.gstin && <p className="mt-0.5">GSTIN: {shop.gstin}</p>}
    <p className="mt-1.5 text-[9px] font-semibold tracking-wider">
      {shop?.gstin ? 'TAX INVOICE' : 'RETAIL BILL'}
    </p>
  </div>
);

export const Row: React.FC<{ label: string; value: string; strong?: boolean }> = ({
  label,
  value,
  strong = false,
}) => (
  <div className="flex justify-between gap-3">
    <dt className="min-w-0 break-words">{label}</dt>
    <dd
      className={`min-w-0 max-w-[65%] shrink-0 break-words text-right text-slate-900 ${strong ? 'font-semibold' : ''}`}
    >
      {value}
    </dd>
  </div>
);

/** Lets another FreshCart shop fill in its purchase with one scan. */
export const BillQr: React.FC<{ id: string }> = ({ id }) => {
  const qr = useMemo(() => qrPath(billCode(id)), [id]);
  return (
    <div className={`${LINE} pt-2.5 text-center text-[9px]`}>
      <svg
        role="img"
        aria-label="QR code of this bill"
        viewBox={`0 0 ${qr.size} ${qr.size}`}
        shapeRendering="crispEdges"
        className="mx-auto h-[28mm] w-[28mm] bg-white"
      >
        <path d={qr.path} fill="#000" />
      </svg>
      <p>Shop owners: scan this in FreshCart Purchases to add these items to your stock.</p>
    </div>
  );
};
