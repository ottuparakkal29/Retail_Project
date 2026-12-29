import React, { useRef, useState } from 'react';
import { CalendarClock, Trash2 } from 'lucide-react';

import { errorMessage, StockChange } from '../api';
import { addExpiryLot, endExpiryLot, ExpiryLot } from '../expiryApi';
import { ProductVariant } from '../types/inventory';
import { daysLeft, expiryText, formatExpiry, SOON_DAYS } from '../utils/expiry';
import { formatKg } from '../utils/format';
import { Dialog } from './team/Dialog';
import { GREEN, INPUT, LABEL, PLAIN } from './team/styles';
import { useClosing } from './team/useClosing';

interface ExpiryDialogProps {
  productName: string;
  variant: ProductVariant;
  /** Of this item; what expires first comes first. */
  lots: ExpiryLot[];
  onClose: () => void;
  /** Shows the change and loads the dates again. */
  onChanged: (change: StockChange | null) => Promise<void>;
}

/** The expiry dates of an item in stock. */
export const ExpiryDialog: React.FC<ExpiryDialogProps> = ({
  productName,
  variant,
  lots,
  onClose,
  onChanged,
}) => {
  const { leaving, close } = useClosing(onClose);
  const [date, setDate] = useState('');
  // null while it follows the number without a date.
  const [typed, setTyped] = useState<string | null>(null);
  const [throwingId, setThrowingId] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const amount = (quantity: number) => (variant.is_loose ? formatKg(quantity) : String(quantity));
  const undated = Number(
    Math.max(
      0,
      variant.stock_quantity - lots.reduce((sum, { quantity }) => sum + quantity, 0)
    ).toFixed(3)
  );
  const quantity = typed ?? String(undated);

  const run = async (save: () => Promise<StockChange | null | void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setProblem('');
    try {
      await onChanged((await save()) ?? null);
      setThrowingId('');
      setDate('');
      setTyped(null);
    } catch (error) {
      setProblem(errorMessage(error));
    }
    busyRef.current = false;
    setBusy(false);
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!date) return setProblem('Choose the expiry date.');
    if (!(Number(quantity) > 0)) return setProblem('Enter how many have this date.');
    if (Number(quantity) > undated)
      return setProblem(`Only ${amount(undated)} in stock have no expiry date yet.`);
    void run(() => addExpiryLot(variant.id, date, Number(quantity)));
  };

  return (
    <Dialog
      title="Expiry dates"
      detail={`${productName} · ${variant.label} · ${amount(variant.stock_quantity)} in stock`}
      Icon={CalendarClock}
      leaving={leaving}
      onClose={close}
    >
      {lots.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-[13px] text-slate-600">
          No expiry date is saved for this item yet.
        </p>
      ) : (
        <ul aria-label="Dates" className="space-y-2.5">
          {lots.map((lot) => {
            const days = daysLeft(lot.expires_on);
            const color =
              days < 0
                ? 'border-red-200 bg-red-50 text-red-800'
                : days <= SOON_DAYS
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : 'border-slate-200 bg-white text-slate-600';
            return (
              <li key={lot.id} className={`rounded-xl border px-4 py-3 ${color}`}>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold tabular-nums text-slate-900">
                      {formatExpiry(lot.expires_on)}
                      <span className="font-normal text-slate-600"> · {amount(lot.quantity)}</span>
                    </p>
                    <p className="text-xs font-medium tabular-nums">
                      {days > SOON_DAYS ? `${days} days left` : expiryText(lot.expires_on)}
                    </p>
                  </div>
                  {throwingId !== lot.id && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void run(() => endExpiryLot(lot.id, false))}
                        title="The items stay in your stock without a date"
                        className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
                      >
                        Remove date
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setThrowingId(lot.id);
                          setProblem('');
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-red-700 transition-colors hover:border-red-300 hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Throw away
                      </button>
                    </div>
                  )}
                </div>
                {throwingId === lot.id && (
                  <div className="mt-3 border-t border-black/10 pt-3">
                    <p className="text-[13px] text-slate-700">
                      Take {amount(lot.quantity)} out of your stock as damaged?
                    </p>
                    <div className="mt-2.5 flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void run(() => endExpiryLot(lot.id, true))}
                        className="h-10 flex-1 rounded-lg bg-red-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-red-800 disabled:opacity-50"
                      >
                        {busy ? 'Saving…' : 'Yes, throw away'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setThrowingId('')}
                        className="h-10 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Keep them
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {undated > 0 ? (
        <form
          noValidate
          aria-label="Add a date"
          onSubmit={handleAdd}
          className="mt-5 border-t border-slate-200 pt-4"
        >
          <p className="text-[13px] text-slate-600">
            {amount(undated)} in stock {undated === 1 ? 'has' : 'have'} no date.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label className={LABEL}>
              Expiry date
              <input
                type="date"
                min="2000-01-01"
                max="2100-01-01"
                disabled={busy}
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setProblem('');
                }}
                className={INPUT}
              />
            </label>
            <label className={LABEL}>
              {variant.is_loose ? 'How many kg' : 'How many'}
              <input
                type="text"
                inputMode={variant.is_loose ? 'decimal' : 'numeric'}
                autoComplete="off"
                disabled={busy}
                value={quantity}
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  if (
                    !(variant.is_loose ? /^\d{0,5}(\.\d{0,3})?$/ : /^\d{0,5}$/).test(e.target.value)
                  )
                    return;
                  setTyped(e.target.value);
                  setProblem('');
                }}
                className={`${INPUT} text-right tabular-nums`}
              />
            </label>
          </div>
          <div className="mt-4 flex gap-2.5">
            <button type="submit" disabled={busy} className={`${GREEN} flex-1`}>
              {busy && !throwingId ? 'Saving…' : 'Add date'}
            </button>
            <button type="button" onClick={close} className={PLAIN}>
              Close
            </button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={close} className={`${PLAIN} mt-5 w-full`}>
          Close
        </button>
      )}
      {problem && (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-800"
        >
          {problem}
        </p>
      )}
    </Dialog>
  );
};
