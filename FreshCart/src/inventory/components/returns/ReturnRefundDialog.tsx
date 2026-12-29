import React, { useMemo, useRef, useState } from 'react';
import { BadgeIndianRupee, Smartphone } from 'lucide-react';

import { RefundTo, refundReturn, ShopReturn, upiLink } from '@/lib/returns';

import { errorMessage, StockChange } from '../../api';
import { formatRupees } from '../../utils/format';
import { qrPath } from '../../utils/qr';
import { Choice } from '../RefundDialog';
import { Dialog } from '../team/Dialog';
import { GREEN, PLAIN } from '../team/styles';
import { useClosing } from '../team/useClosing';

interface ReturnRefundDialogProps {
  item: ShopReturn;
  onClose: () => void;
  onRefunded: (changes: StockChange[]) => void;
  /** The return may have changed; load it again. */
  onProblem: () => void;
}

/** Gives the money of a return back, with a code to pay it from the owner's phone. */
export const ReturnRefundDialog: React.FC<ReturnRefundDialogProps> = ({
  item,
  onClose,
  onRefunded,
  onProblem,
}) => {
  const { leaving, close } = useClosing(onClose);
  const [payment, setPayment] = useState<RefundTo>(item.refund_to);
  const [isRestocked, setIsRestocked] = useState(
    item.reason !== 'damaged' && item.reason !== 'expired' && item.reason !== 'quality'
  );
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [problem, setProblem] = useState('');
  const amount = item.amount ?? 0;
  const charges = item.charges ?? 0;
  const link =
    payment === 'upi' && item.upi_id && amount > 0
      ? upiLink(item.upi_id, item.customer_name ?? 'Customer', amount, item.return_number)
      : '';
  const qr = useMemo(() => (link ? qrPath(link) : null), [link]);

  const handleRefund = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    try {
      onRefunded(await refundReturn(item.id, amount, payment, isRestocked));
      close();
    } catch (error) {
      setProblem(errorMessage(error));
      onProblem();
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Dialog
      title="Give money back"
      detail={`${item.return_number} · ${item.customer_name ?? 'Customer'}`}
      Icon={BadgeIndianRupee}
      leaving={leaving}
      onClose={saving ? () => {} : close}
    >
      <ul className="space-y-1.5 text-sm text-slate-700">
        {item.items.map((line) => (
          <li key={line.order_item_id} className="flex justify-between gap-3">
            <span className="min-w-0 break-words">
              {`${line.name} ${line.label}`.trim()} × {line.quantity}
            </span>
          </li>
        ))}
        {charges > 0 && (
          <>
            <li className="flex justify-between gap-3 border-t border-slate-200 pt-2 tabular-nums">
              <span>Items</span>
              {formatRupees(amount - charges)}
            </li>
            <li className="flex justify-between gap-3 tabular-nums">
              <span>Delivery and handling, as it is the shop’s fault</span>
              {formatRupees(charges)}
            </li>
          </>
        )}
      </ul>
      <p className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-[#F0FDF4] px-4 py-3 text-[#15803D]">
        <span className="text-[13px] font-semibold">Give back</span>
        <span className="font-display text-2xl font-bold tabular-nums">{formatRupees(amount)}</span>
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Choice<RefundTo>
          label="Give the money by"
          options={[
            { value: 'cash', label: 'Cash' },
            { value: 'upi', label: 'GPay / UPI' },
          ]}
          value={payment}
          disabled={saving}
          onChange={setPayment}
        />
        <Choice
          label={item.reason === 'missing' ? 'Is it still in the shop?' : 'Are the items fine?'}
          options={[
            { value: true, label: 'Back in stock' },
            { value: false, label: item.reason === 'missing' ? 'No, lost' : 'Damaged' },
          ]}
          value={isRestocked}
          disabled={saving}
          onChange={setIsRestocked}
        />
      </div>

      {payment === 'upi' &&
        (qr ? (
          <div className="animate-rise-in mt-4 flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 p-4">
            <svg
              role="img"
              aria-label="QR code to pay the customer"
              viewBox={`0 0 ${qr.size} ${qr.size}`}
              shapeRendering="crispEdges"
              className="h-36 w-36 shrink-0 bg-white"
            >
              <path d={qr.path} fill="#000" />
            </svg>
            <div className="min-w-0 flex-1 basis-40">
              <p className="text-sm font-semibold">Scan with GPay or PhonePe</p>
              <p className="mt-0.5 break-all text-[13px] text-slate-600">{item.upi_id}</p>
              <a href={link} className={`${PLAIN} mt-3 sm:hidden`}>
                <Smartphone className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
                Open payment app
              </a>
              <p className="mt-2 text-xs text-slate-500">
                Pay first, then press the green button. FreshCart does not send the money itself.
              </p>
            </div>
          </div>
        ) : (
          <p className="mt-4 rounded-xl border border-slate-200 px-4 py-3 text-[13px] text-slate-600">
            The customer gave no UPI ID. Pay to their phone number: {item.customer_phone ?? 'none'}.
          </p>
        ))}
      {problem && (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-800"
        >
          {problem}
        </p>
      )}
      <p className="mt-3 text-xs text-slate-500">This cannot be undone.</p>
      <div className="mt-3 flex flex-wrap gap-2.5">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleRefund()}
          className={`${GREEN} flex-1`}
        >
          {saving ? 'Saving…' : `I gave ${formatRupees(amount)} back`}
        </button>
        <button type="button" disabled={saving} onClick={close} className={`${PLAIN} flex-1`}>
          Go back
        </button>
      </div>
    </Dialog>
  );
};
