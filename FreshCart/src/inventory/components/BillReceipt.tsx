import React from 'react';
import { Undo2 } from 'lucide-react';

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
import { BillQr, LINE, ReceiptFrame, ReceiptShop, Row } from './ReceiptFrame';

const BILL_PAYMENT_LABELS = { cash: 'Cash', upi: 'GPay / UPI', credit: 'Pay Later' };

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

export const BillReceipt: React.FC<BillReceiptProps> = ({
  sale,
  shopName,
  shop,
  printNow,
  onClose,
  onRefund,
}) => {
  const totals = saleTotals(sale);
  // Shown once below the items, not on each of them.
  const billDiscount = sale.bill_discount ?? 0;
  const hasGst = totals.missing < sale.items.length;

  return (
    <ReceiptFrame
      billNumber={billNumber(sale)}
      printNow={printNow}
      problem={
        shop
          ? undefined
          : 'Your shop’s address and GST number could not be loaded. Close this and open the bill again from Saved Bills before you print it.'
      }
      actions={
        canRefund(sale) && (
          <button
            type="button"
            onClick={() => onRefund(sale)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:border-red-300 hover:text-red-700"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            Refund
          </button>
        )
      }
      onClose={onClose}
    >
      <ReceiptShop name={shopName} shop={shop} />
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
                {formatAmount(billDiscount ? item.price * item.quantity : saleItemTotal(item))}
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
          <Row label="Payment Mode" value={BILL_PAYMENT_LABELS[sale.payment_method]} strong />
          {!!sale.credit_rupees && (
            <>
              <Row label="Paid Now" value={`₹${formatAmount(totals.total - sale.credit_rupees)}`} />
              <Row label="To Pay Later" value={`₹${formatAmount(sale.credit_rupees)}`} strong />
            </>
          )}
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
            {gst.total > 0 && <Row label="GST inside" value={`-₹${formatAmount(gst.total)}`} />}
            {refund.reason && <Row label="Reason:" value={refund.reason} />}
            {!!refund.credit_rupees && (
              <Row
                label="Taken off credit"
                value={`-₹${formatAmount(refund.credit_rupees)}`}
                strong
              />
            )}
            {refund.payment_method !== 'credit' && (
              <Row
                label={`Paid back (${refund.payment_method === 'cash' ? 'Cash' : 'UPI'})`}
                value={`-₹${formatAmount(refund.amount_rupees - (refund.credit_rupees ?? 0))}`}
                strong
              />
            )}
          </dl>
        );
      })}
      {!!sale.refunds?.length && (
        <dl className={`${LINE} pt-2.5`}>
          <Row
            label={sale.credit_rupees ? 'Bill after refund' : 'Paid after refund'}
            value={`₹${formatAmount(totals.total - refundedAmount(sale))}`}
            strong
          />
        </dl>
      )}

      {canRefund(sale) && <BillQr id={sale.id} />}

      <div className={`${LINE} pt-2.5 text-center text-[9px]`}>
        {hasGst && <p>Prices include GST.</p>}
        <p>Thank you for shopping at {shopName}!</p>
      </div>
    </ReceiptFrame>
  );
};
