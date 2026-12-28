import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Printer, X } from 'lucide-react';

import { GstSummary } from '../components/GstSummary';
import { formatRupees } from '../utils/format';
import { round } from '../utils/gst';
import { formatDate, formatTime, paymentLabel, signOf } from './analytics';
import type { Transaction } from './types';

interface ReceiptDrawerProps {
  transaction: Transaction;
  shopName: string;
  /** null when the shop has none saved. */
  gstin: string | null;
  onClose: () => void;
}

export function ReceiptDrawer({ transaction, shopName, gstin, onClose }: ReceiptDrawerProps) {
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const isCompleted = transaction.status === 'Completed';
  const isCancelled = transaction.status === 'Cancelled';
  const isPending = transaction.status === 'Pending';
  const isRefund = signOf(transaction) < 0;

  const handleCopyOrderId = async () => {
    try {
      await navigator.clipboard.writeText(transaction.reference);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard API may be restricted in some sandboxed contexts
      setCopiedId(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  // Outside the page, so that printing can hide the page and keep the receipt.
  return createPortal(
    <div
      className="inventory-app receipt-drawer fixed inset-0 z-50 flex justify-end text-[#1C1917]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-drawer-title"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[#1C1917]/30 backdrop-blur-[1px] transition-opacity no-print"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-over Panel */}
      <aside className="animate-drawer-right relative z-10 flex h-full w-full max-w-[460px] flex-col bg-[#FFFFFF] border-l border-[#E5E7EB]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-6 py-4">
          <div>
            <h2
              id="receipt-drawer-title"
              className="font-display text-base font-semibold text-[#1C1917]"
            >
              {isRefund ? 'Refund' : 'Order Receipt'}
            </h2>
            <p className="mt-0.5 font-mono text-xs text-[#78716C]">{transaction.reference}</p>
            <p className="mt-0.5 text-xs text-[#57534E]">
              {shopName}
              {gstin && ` · GSTIN ${gstin}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            autoFocus
            aria-label="Close receipt"
            className="no-print inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#57534E] transition-colors hover:bg-[#F5F5F4] hover:text-[#1C1917] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Printable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-6">
          {/* Amount Summary */}
          <div className="rounded-xl bg-[#F0FDF4] p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-[#166534]">
                  {isCancelled
                    ? 'Cancelled Order'
                    : isPending
                      ? 'Pending Settlement'
                      : isRefund
                        ? 'Paid Back'
                        : 'Settled Amount'}
                </p>
                <p
                  className={`mt-1 font-display text-3xl font-bold tracking-tight tabular-nums ${
                    isCancelled
                      ? 'text-[#78716C] line-through'
                      : isPending
                        ? 'text-[#B45309]'
                        : 'text-[#14532D]'
                  }`}
                >
                  {formatRupees(transaction.totalAmount)}
                </p>
              </div>
              <span
                className={`text-xs font-semibold ${
                  isCompleted ? 'text-[#15803D]' : isPending ? 'text-[#B45309]' : 'text-[#B91C1C]'
                }`}
              >
                {transaction.status}
              </span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-[#166534]/80 tabular-nums">
              <span>{formatDate(transaction.date)}</span>
              <span aria-hidden="true">·</span>
              <span>{formatTime(transaction.date)}</span>
              <span aria-hidden="true">·</span>
              <span>{transaction.stage}</span>
            </div>
          </div>

          {/* Customer & Payment Details */}
          <div className="mt-6 space-y-3 border-b border-[#E5E7EB] pb-6 text-sm">
            <div className="flex items-start justify-between gap-4">
              <span className="text-[#78716C]">Buyer</span>
              <div className="text-right">
                <p className="font-semibold text-[#1C1917]">{transaction.customerName}</p>
                <p className="text-xs text-[#57534E]">{transaction.channel}</p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <span className="text-[#78716C]">Contact</span>
              <span className="font-mono text-xs text-[#1C1917] tabular-nums">
                {transaction.customerPhone ?? 'Not given'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-4">
              <span className="text-[#78716C]">Payment Method</span>
              <span className="font-medium text-[#1C1917]">
                {transaction.paymentMethod === 'Shop bill'
                  ? 'Not recorded'
                  : paymentLabel(transaction)}
              </span>
            </div>
          </div>

          {/* Itemized Bill */}
          <div className="mt-6">
            <h3 className="font-display text-sm font-semibold text-[#1C1917]">Itemized Bill</h3>
            <ul className="mt-3 divide-y divide-[#F3F4F6] border-t border-b border-[#E5E7EB]">
              {transaction.items.map((item, index) => (
                <li key={index} className="flex items-start justify-between gap-4 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-[#1C1917]">{item.name}</p>
                    <p className="mt-0.5 text-xs text-[#78716C] tabular-nums">
                      {item.packSize && (
                        <>
                          {item.packSize} <span aria-hidden="true">·</span>{' '}
                        </>
                      )}
                      {item.quantity} × {formatRupees(item.unitPrice)}
                      {item.unitPrice * item.quantity - item.lineTotal >= 0.01 &&
                        ` · ${formatRupees(round(item.unitPrice * item.quantity - item.lineTotal))} off`}
                      {item.hsnCode && ` · HSN ${item.hsnCode}`}
                    </p>
                  </div>
                  <span className="shrink-0 font-semibold text-[#1C1917] tabular-nums">
                    {formatRupees(item.lineTotal)}
                  </span>
                </li>
              ))}
            </ul>

            {/* Totals Breakdown */}
            <dl className="mt-4 space-y-2 text-sm tabular-nums">
              <div className="flex items-center justify-between text-[#57534E]">
                <dt>Subtotal</dt>
                <dd>{formatRupees(transaction.subtotal)}</dd>
              </div>
              {transaction.charges.map(({ label, amount }) => (
                <div key={label} className="flex items-center justify-between text-[#57534E]">
                  <dt>{label}</dt>
                  <dd>{formatRupees(amount)}</dd>
                </div>
              ))}
              <div className="flex items-center justify-between border-t border-[#E5E7EB] pt-3 font-display text-base font-bold text-[#1C1917]">
                <dt>Grand Total</dt>
                <dd>{formatRupees(transaction.totalAmount)}</dd>
              </div>
            </dl>
            <ul className="mt-4 space-y-1.5 text-xs text-[#57534E]">
              <GstSummary
                items={transaction.items.map((item) => ({
                  amount: item.lineTotal,
                  rate: item.gstRate,
                }))}
                discount={transaction.discount}
              />
            </ul>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center gap-3 border-t border-[#E5E7EB] bg-[#FAFAF9] px-6 py-4 no-print">
          <button
            type="button"
            onClick={handleCopyOrderId}
            className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#1C1917] transition-colors hover:bg-[#F5F5F4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D]"
          >
            {copiedId ? (
              <>
                <Check className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
                <span>Copied ID</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4 text-[#57534E]" aria-hidden="true" />
                <span>Copy Order ID</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#15803D] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#166534] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D] focus-visible:ring-offset-2"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            <span>Print Receipt</span>
          </button>
        </div>
      </aside>
    </div>,
    document.body
  );
}
