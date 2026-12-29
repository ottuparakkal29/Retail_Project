import { useRef, useState } from 'react';
import { BadgeIndianRupee, KeyRound, RefreshCw } from 'lucide-react';

import { errorMessage } from '@/inventory/api';
import { ReturnProgress } from '@/inventory/components/returns/ReturnProgress';
import { cancelReturn, customerReturnStatus, MyReturn, reasonOf, returnSteps } from '@/lib/returns';

import { formatRupees } from '../../data/mockStoreData';

interface ReturnPanelProps {
  item: MyReturn;
  onChanged: () => Promise<void>;
}

/** Where one return of an order is. */
export function ReturnPanel({ item, onChanged }: ReturnPanelProps) {
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [problem, setProblem] = useState('');
  const isRefund = item.kind === 'refund';
  const failed = item.status === 'rejected' || item.status === 'cancelled';
  const status = customerReturnStatus(item, formatRupees);
  const Icon = isRefund ? BadgeIndianRupee : RefreshCw;
  // Nobody comes for a missing item, and the shop needs no code for one that is brought to it.
  const showsCode =
    item.code &&
    (item.kind === 'replace' ||
      (item.fulfillment_type === 'delivery' && item.reason !== 'missing'));

  async function handleCancel() {
    if (savingRef.current) return;
    if (!confirming) return setConfirming(true);
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    try {
      await cancelReturn(item.id);
    } catch (error) {
      setProblem(errorMessage(error));
    }
    await onChanged();
    setConfirming(false);
    setSaving(false);
    savingRef.current = false;
  }

  return (
    <section
      aria-label={`Return ${item.return_number}`}
      className="animate-rise-in mx-4 mb-5 overflow-hidden rounded-xl border border-emerald-200 bg-[#F7FEF9] sm:mx-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 pt-4">
        <div className="flex min-w-0 flex-1 gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-white text-emerald-700">
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900">
              {isRefund ? 'Return for money back' : 'Replacement'}
              <span className="font-normal text-slate-600"> · {item.return_number}</span>
            </p>
            <p className="break-words text-[13px] text-slate-600">
              {item.items
                .map(({ name, label, quantity }) => `${`${name} ${label}`.trim()} × ${quantity}`)
                .join(', ')}
              {' · '}
              {reasonOf(item.reason).label}
            </p>
          </div>
        </div>
        {isRefund && !failed && (
          <p className="text-right">
            <span className="block text-xs text-slate-500">
              {item.status === 'completed' ? 'You got' : 'You get'}
            </span>
            <span className="text-base font-semibold tabular-nums text-emerald-700">
              {formatRupees(item.amount ?? 0)}
            </span>
          </p>
        )}
      </div>

      <p className="break-words px-4 pt-3 text-sm text-slate-700" role="status">
        <span className={`font-semibold ${failed ? 'text-red-700' : 'text-emerald-800'}`}>
          {status.label}
        </span>
        {' · '}
        {status.detail}
      </p>
      {item.message && !failed && (
        <p className="mx-4 mt-2.5 break-words rounded-lg bg-white px-3 py-2 text-[13px] text-slate-700">
          <span className="font-semibold">{item.shop_name}:</span> {item.message}
        </p>
      )}

      {!failed && (
        <div className="px-2 pb-1 pt-4">
          <ReturnProgress
            steps={returnSteps(item)}
            status={item.status}
            kind={item.kind}
            times={item.step_times}
          />
        </div>
      )}

      {showsCode && (
        <div className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-white px-4 py-3">
          <p className="flex min-w-0 items-center gap-2.5 text-sm text-emerald-900">
            <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <span className="block font-semibold">Return code</span>
              {isRefund
                ? 'Tell it only when you hand over the item.'
                : 'Tell it only when you have the new item.'}
            </span>
          </p>
          <p
            aria-label={`Return code ${item.code}`}
            className="flex gap-1.5 text-lg font-bold tabular-nums text-emerald-900"
          >
            {[...item.code!].map((digit, index) => (
              <span
                key={index}
                aria-hidden="true"
                className="flex h-9 w-8 items-center justify-center rounded-md border border-emerald-200 bg-emerald-50"
              >
                {digit}
              </span>
            ))}
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 px-4 pb-4 pt-3">
        {item.status === 'requested' && (
          <>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleCancel()}
              className="rounded-lg border border-red-200 bg-white px-3.5 py-2 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:opacity-60"
            >
              {saving ? 'Cancelling…' : confirming ? 'Yes, cancel it' : 'Cancel request'}
            </button>
            {confirming && !saving && (
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                Keep it
              </button>
            )}
          </>
        )}
        {problem && (
          <p role="alert" className="text-sm font-medium text-red-700">
            {problem}
          </p>
        )}
      </div>
    </section>
  );
}
