import React, { useRef, useState } from 'react';
import { ReceiptText } from 'lucide-react';

import { errorMessage, StockChange } from '../../api';
import { cancelPurchase, Purchase, setPurchasePaid } from '../../purchasesApi';
import { formatAmount } from '../../utils/bill';
import { formatRupees } from '../../utils/format';
import { Dialog } from '../team/Dialog';
import { count, GREEN, PLAIN } from '../team/styles';
import { useClosing } from '../team/useClosing';

export const formatBillDate = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

export const PurchaseStatus: React.FC<{ purchase: Purchase }> = ({ purchase }) => {
  const [label, color] = purchase.cancelled_at
    ? ['Cancelled', 'bg-slate-100 text-slate-600']
    : purchase.is_paid
      ? ['Paid', 'bg-emerald-100 text-emerald-800']
      : ['To pay', 'bg-amber-100 text-amber-900'];
  return (
    <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${color}`}>{label}</span>
  );
};

interface PurchaseDialogProps {
  purchase: Purchase;
  onClose: () => void;
  onStockChanged: (changes: StockChange[]) => void;
  /** After a change was saved. */
  onChanged: (title: string) => void;
}

export const PurchaseDialog: React.FC<PurchaseDialogProps> = ({
  purchase,
  onClose,
  onStockChanged,
  onChanged,
}) => {
  const { leaving, close } = useClosing(onClose);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [problem, setProblem] = useState('');

  const run = async (title: string, save: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setProblem('');
    try {
      await save();
      onChanged(title);
      close();
    } catch (error) {
      setProblem(errorMessage(error));
      busyRef.current = false;
      setBusy(false);
    }
  };

  const saved = purchase.items.reduce((sum, item) => sum + (item.discount ?? 0), 0);
  return (
    <Dialog
      title={purchase.supplier_name}
      detail={[
        formatBillDate(purchase.bill_date),
        purchase.bill_number && `Bill ${purchase.bill_number}`,
      ]
        .filter(Boolean)
        .join(' · ')}
      Icon={ReceiptText}
      leaving={leaving}
      onClose={close}
    >
      <PurchaseStatus purchase={purchase} />
      <ul className="mt-3 divide-y divide-slate-200 border-y border-slate-200">
        {purchase.items.map((item) => (
          <li key={item.variant_id} className="flex items-start justify-between gap-4 py-2.5">
            <div className="min-w-0">
              <p className="break-words text-[13px] font-semibold">
                {item.name} <span className="font-normal text-slate-500">{item.label}</span>
              </p>
              <p className="text-xs tabular-nums text-slate-500">
                {item.price_for &&
                  `${count(item.quantity / item.price_for, item.is_loose ? 'sack' : 'carton')} of ${item.price_for}: `}
                {item.quantity} × {formatRupees(item.cost)}
                {item.gst_rate !== null && ` · ${item.gst_rate}% GST`}
              </p>
              {!!item.discount && (
                <p className="text-xs font-medium tabular-nums text-emerald-700">
                  Discount -{formatRupees(item.discount)}
                </p>
              )}
              {item.expires_on && (
                <p className="text-xs tabular-nums text-slate-500">
                  Expiry date {formatBillDate(item.expires_on)}
                </p>
              )}
            </div>
            <span className="shrink-0 text-[13px] font-semibold tabular-nums">
              ₹{formatAmount(item.total)}
            </span>
          </li>
        ))}
      </ul>
      <dl className="mt-3 space-y-1.5 text-[13px] tabular-nums">
        {saved > 0 && (
          <div className="flex justify-between font-medium text-emerald-700">
            <dt>Discount you got</dt>
            <dd>-₹{formatAmount(saved)}</dd>
          </div>
        )}
        <div className="flex justify-between text-slate-600">
          <dt>GST inside</dt>
          <dd>₹{formatAmount(purchase.gst_rupees)}</dd>
        </div>
        <div className="flex justify-between text-base font-bold">
          <dt>Total</dt>
          <dd>₹{formatAmount(purchase.total_rupees)}</dd>
        </div>
      </dl>
      {problem && (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-800"
        >
          {problem}
        </p>
      )}
      {!purchase.cancelled_at &&
        (confirming ? (
          <div className="mt-5">
            <p className="text-[13px] text-slate-700">
              Cancel this purchase? Its {purchase.unit_count}{' '}
              {purchase.unit_count === 1 ? 'unit goes' : 'units go'} out of your stock again.
            </p>
            <div className="mt-3 flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run('Purchase cancelled', async () =>
                    onStockChanged(await cancelPurchase(purchase.id))
                  )
                }
                className="inline-flex h-11 flex-1 items-center justify-center whitespace-nowrap rounded-xl bg-red-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-red-800 disabled:opacity-50"
              >
                {busy ? 'Cancelling…' : 'Yes, cancel it'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirming(false)}
                className={`${PLAIN} flex-1`}
              >
                Keep it
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(purchase.is_paid ? 'Marked as not paid' : 'Marked as paid', () =>
                  setPurchasePaid(purchase.id, !purchase.is_paid)
                )
              }
              className={`${purchase.is_paid ? PLAIN : GREEN} flex-1`}
            >
              {purchase.is_paid ? 'Mark as not paid' : 'Mark as paid'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirming(true)}
              className={`${PLAIN} flex-1 hover:border-red-300 hover:text-red-700`}
            >
              Cancel purchase
            </button>
          </div>
        ))}
    </Dialog>
  );
};
