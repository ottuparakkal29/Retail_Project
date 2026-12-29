import React, { useCallback, useEffect, useState } from 'react';
import { ReceiptText } from 'lucide-react';

import { Order, orderCharges } from '@/lib/orders';

import { errorMessage, loadOrderBillDetails } from '../api';
import { ShopReceiptDetails } from '../types/inventory';
import { formatAmount, formatBillTime } from '../utils/bill';
import { billGst, round } from '../utils/gst';
import { BillQr, LINE, ReceiptFrame, ReceiptShop, Row } from './ReceiptFrame';

/** Opens the bill of an online order. Nothing until the shop has accepted the order. */
export const OrderBillButton: React.FC<{ order: Order }> = ({ order }) => {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  if (['pending', 'rejected', 'cancelled'].includes(order.status)) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 py-2 text-[13px] font-medium text-slate-700 transition-colors hover:bg-slate-50"
      >
        <ReceiptText className="h-4 w-4 text-emerald-700" aria-hidden="true" />
        View Bill
      </button>
      {open && <OrderReceipt order={order} onClose={close} />}
    </>
  );
};

const OrderReceipt: React.FC<{ order: Order; onClose: () => void }> = ({ order, onClose }) => {
  const [shop, setShop] = useState<(ShopReceiptDetails & { name: string }) | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    let left = false;
    loadOrderBillDetails(order.id).then(
      (details) => !left && setShop(details),
      (error) => !left && setProblem(errorMessage(error))
    );
    return () => {
      left = true;
    };
  }, [order.id]);

  const shopName = shop?.name ?? order.business_profiles?.business_name ?? 'FreshCart shop';
  const items = order.order_items;
  const gst = billGst(
    items.map((item) => ({ amount: item.total_price, rate: item.gst_rate })),
    order.discount_amount
  );
  const half = round(gst.lines.reduce((sum, line) => sum + line.cgst, 0));
  const units = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <ReceiptFrame
      billNumber={order.order_number}
      loading={!shop}
      problem={problem}
      onClose={onClose}
    >
      <ReceiptShop name={shopName} shop={shop} />

      <dl className={`${LINE} space-y-1 pt-2.5`}>
        <Row label="Order No:" value={order.order_number} strong />
        <Row label="Date:" value={formatBillTime(order.created_at)} />
        <Row label="Customer:" value={order.customer_name ?? 'Customer'} strong />
        {order.customer_phone && <Row label="Phone:" value={order.customer_phone} />}
        {order.fulfillment_type === 'delivery' && order.delivery_address && (
          <Row label="Deliver to:" value={order.delivery_address} />
        )}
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
          {items.map((item) => (
            <tr key={item.id} className="align-top text-slate-900">
              <td className="break-words pt-1.5">
                <span className="font-semibold">{item.product_name}</span>
                <span className="block text-[9px] text-slate-600">
                  {[
                    item.variant_label,
                    item.bulk_note,
                    item.hsn_code && `HSN ${item.hsn_code}`,
                    typeof item.gst_rate === 'number' && `GST ${item.gst_rate}%`,
                  ]
                    .filter(Boolean)
                    .join(' - ')}
                </span>
              </td>
              <td className="px-1 pt-1.5 text-right">{item.quantity}</td>
              <td className="px-1 pt-1.5 text-right">
                {formatAmount(item.total_price / item.quantity)}
              </td>
              <td className="pt-1.5 text-right font-semibold">{formatAmount(item.total_price)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className={`${LINE} space-y-1 pt-2.5`}>
        <Row label="Items / Units" value={`${items.length} / ${units}`} />
        <Row label="Items Total" value={`₹${formatAmount(order.subtotal)}`} />
        {gst.lines.length > 0 && (
          <>
            <Row label="CGST inside" value={`₹${formatAmount(half)}`} />
            <Row label="SGST inside" value={`₹${formatAmount(half)}`} />
          </>
        )}
        {orderCharges(order).map(({ label, amount }) => (
          <Row
            key={label}
            label={label}
            value={`${amount < 0 ? '-' : ''}₹${formatAmount(Math.abs(amount))}`}
          />
        ))}
      </dl>

      <p
        className={`${LINE} flex items-center justify-between gap-2 pt-2.5 text-xs font-bold text-slate-900`}
      >
        <span>GRAND TOTAL</span>
        <span className="text-[15px] text-[#15803D]">₹{formatAmount(order.total_amount)}</span>
      </p>
      <dl className={`${LINE} pt-2.5`}>
        <Row
          label="Payment Mode"
          value={order.fulfillment_type === 'pickup' ? 'Cash at shop' : 'Cash on delivery'}
          strong
        />
      </dl>

      <BillQr id={order.id} />

      <div className={`${LINE} pt-2.5 text-center text-[9px]`}>
        {gst.lines.length > 0 && <p>Prices include GST.</p>}
        <p>Thank you for shopping at {shopName}!</p>
      </div>
    </ReceiptFrame>
  );
};
