import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Printer, Undo2, X } from 'lucide-react';

import { Sale, ShopReceiptDetails } from '../types/inventory';
import {
  billNumber,
  discountLabel,
  formatAmount,
  formatBillTime,
  formatRoundOff,
  saleItemTotal,
  saleTotals,
} from '../utils/bill';
import { billGst } from '../utils/gst';
import { canRefund, refundedAmount } from '../utils/refund';

interface BillReceiptProps {
  sale: Sale;
  shopName: string;
  /** null when they could not be loaded. */
  shop: ShopReceiptDetails | null;
  /** Opens the print window straight away. */
  printNow: boolean;
  onClose: () => void;
  onRefund: (sale: Sale) => void;
}

const LINE = 'border-t border-dashed border-slate-400';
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

export const BillReceipt: React.FC<BillReceiptProps> = ({
  sale,
  shopName,
  shop,
  printNow,
  onClose,
  onRefund,
}) => {
  const receiptRef = useRef<HTMLDivElement>(null);
  const totals = saleTotals(sale);
  // Shown once below the items, not on each of them.
  const billDiscount = sale.bill_discount ?? 0;
  const hasGst = totals.missing < sale.items.length;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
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
            <p className="text-[11px] text-slate-500">{billNumber(sale)} · 80mm POS format</p>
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
            <div className="text-center">
              <p className="font-display text-[15px] font-bold leading-tight text-slate-900">
                {shopName}
              </p>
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

            <dl className={`${LINE} space-y-1 pt-2.5`}>
              <Row label="Bill No:" value={billNumber(sale)} strong />
              <Row label="Date:" value={formatBillTime(sale.created_at)} />
              <Row label="Customer:" value={sale.customer_name ?? 'Walk-in Customer'} strong />
              {sale.customer_phone && <Row label="Phone:" value={sale.customer_phone} />}
            </dl>

            <table className={`${LINE} w-full`}>
              <thead>
                <tr className="border-b border-dashed border-slate-300 text-slate-900">
                  <th className="py-2 text-left font-semibold">Item</th>
                  <th className="px-1 py-2 text-right font-semibold">Qty</th>
                  <th className="px-1 py-2 text-right font-semibold">Rate</th>
                  <th className="py-2 text-right font-semibold">Amt</th>
                </tr>
              </thead>
              <tbody>
                {sale.items.map((item) => (
                  <tr key={item.variant_id} className="align-top text-slate-900">
                    <td className="break-words pt-1.5">
                      <span className="font-semibold">{item.name}</span>
                      <span className="block text-[9px] text-slate-600">
                        {[
                          item.label,
                          item.hsn_code && `HSN ${item.hsn_code}`,
                          typeof item.gst_rate === 'number' && `GST ${item.gst_rate}%`,
                        ]
                          .filter(Boolean)
                          .join(' - ')}
                      </span>
                      {!!item.discount && !billDiscount && (
                        <span className="block text-[9px] text-slate-600">
                          Discount -{formatAmount(item.discount)}
                        </span>
                      )}
                    </td>
                    <td className="px-1 pt-1.5 text-right">{item.quantity}</td>
                    <td className="px-1 pt-1.5 text-right">{formatAmount(item.price)}</td>
                    <td className="pt-1.5 text-right font-semibold">
                      {formatAmount(
                        billDiscount ? item.price * item.quantity : saleItemTotal(item)
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <dl className={`${LINE} space-y-1 pt-2.5`}>
              <Row label="Items / Units" value={`${sale.items.length} / ${totals.units}`} />
              {billDiscount > 0 && (
                <Row label="Items Total" value={`₹${formatAmount(totals.subtotal)}`} />
              )}
              {totals.discount > 0 && (
                <Row
                  label={discountLabel(sale.bill_discount_percent)}
                  value={`-₹${formatAmount(totals.discount)}`}
                />
              )}
              {hasGst && (
                <>
                  <Row label="Taxable Subtotal" value={`₹${formatAmount(totals.taxable)}`} />
                  <Row label="CGST" value={`₹${formatAmount(totals.cgst)}`} />
                  <Row label="SGST" value={`₹${formatAmount(totals.sgst)}`} />
                </>
              )}
              <Row label="Round Off" value={formatRoundOff(totals.roundOff)} />
            </dl>

            <p
              className={`${LINE} flex items-center justify-between gap-2 pt-2.5 text-xs font-bold text-slate-900`}
            >
              <span>GRAND TOTAL</span>
              <span className="text-[15px] text-[#15803D]">₹{formatAmount(totals.total)}</span>
            </p>

            {sale.payment_method && (
              <dl className={`${LINE} space-y-1 pt-2.5`}>
                <Row
                  label="Payment Mode"
                  value={sale.payment_method === 'cash' ? 'Cash' : 'GPay / UPI'}
                  strong
                />
                {typeof sale.cash_received === 'number' && (
                  <>
                    <Row label="Cash Received" value={`₹${formatAmount(sale.cash_received)}`} />
                    <Row
                      label="Return Change"
                      value={`₹${formatAmount(sale.cash_received - totals.total)}`}
                      strong
                    />
                  </>
                )}
              </dl>
            )}

            {sale.refunds?.map((refund) => {
              const gst = billGst(
                refund.items.map((item) => ({ amount: item.amount, rate: item.gst_rate }))
              );
              return (
                <dl key={refund.id} className={`${LINE} space-y-1 pt-2.5`}>
                  <Row label="REFUND" value={refund.refund_number} strong />
                  <Row label="Date:" value={formatBillTime(refund.created_at)} />
                  {refund.items.map((item) => (
                    <Row
                      key={item.variant_id}
                      label={`${item.name} ${item.label} x ${item.quantity}`}
                      value={`-${formatAmount(item.amount)}`}
                    />
                  ))}
                  {gst.total > 0 && (
                    <Row label="GST inside" value={`-₹${formatAmount(gst.total)}`} />
                  )}
                  {refund.reason && <Row label="Reason:" value={refund.reason} />}
                  <Row
                    label={`Paid back (${refund.payment_method === 'cash' ? 'Cash' : 'UPI'})`}
                    value={`-₹${formatAmount(refund.amount_rupees)}`}
                    strong
                  />
                </dl>
              );
            })}
            {!!sale.refunds?.length && (
              <dl className={`${LINE} pt-2.5`}>
                <Row
                  label="Paid after refund"
                  value={`₹${formatAmount(totals.total - refundedAmount(sale))}`}
                  strong
                />
              </dl>
            )}

            <div className={`${LINE} pt-2.5 text-center text-[9px]`}>
              {hasGst && <p>Prices include GST.</p>}
              <p>Thank you for shopping at {shopName}!</p>
            </div>
          </div>
        </div>

        <div className="no-print border-t border-slate-200 p-2.5">
          {!shop && (
            <p role="alert" className="mb-2 text-xs text-red-700">
              Your shop’s address and GST number could not be loaded. Close this and open the bill
              again from Saved Bills before you print it.
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              autoFocus
              onClick={() => receiptRef.current && printReceipt(receiptRef.current)}
              className="flex flex-1 items-center justify-center gap-2 rounded-md bg-[#15803D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#166534]"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              Print Receipt
            </button>
            {canRefund(sale) && (
              <button
                type="button"
                onClick={() => onRefund(sale)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:border-red-300 hover:text-red-700"
              >
                <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                Refund
              </button>
            )}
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

const Row: React.FC<{ label: string; value: string; strong?: boolean }> = ({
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
