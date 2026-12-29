import React, { useRef, useState } from 'react';
import { CircleCheck, MapPin, Navigation, Phone, RefreshCw, Undo2 } from 'lucide-react';

import { formatTimestamp } from '@/inventory/utils/format';
import { reasonOf, ReturnJob } from '@/lib/returns';

interface ReturnJobCardProps {
  job: ReturnJob;
  shopName: string;
  onDirections: () => void;
  /** Resolves to an error message, or null when saved. */
  onFinish: (code: string) => Promise<string | null>;
}

const BUTTON =
  'inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-stone-300 px-3.5 text-sm font-medium text-stone-800 transition-colors hover:bg-stone-50';

/** Something to take from a customer, or to exchange for a new one. */
export function ReturnJobCard({ job, shopName, onDirections, onFinish }: ReturnJobCardProps) {
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const isExchange = job.kind === 'replace';
  const isMissing = job.reason === 'missing';
  const steps = [
    ...(isExchange ? [`Take the new item from ${shopName}.`] : []),
    isMissing
      ? 'Give it to the customer. There is nothing to take back.'
      : isExchange
        ? 'Give it to the customer and take the old item.'
        : 'Take the item from the customer.',
    ...(isMissing ? [] : [`Bring the ${isExchange ? 'old ' : ''}item to ${shopName}.`]),
  ];

  const handleFinish = async (event: React.FormEvent) => {
    event.preventDefault();
    if (savingRef.current) return;
    if (code.length !== 4) return setProblem('Enter the 4 digits.');
    savingRef.current = true;
    setSaving(true);
    setProblem((await onFinish(code)) ?? '');
    setSaving(false);
    savingRef.current = false;
  };

  return (
    <article
      aria-label={`Return ${job.return_number}`}
      className="rounded-2xl border border-stone-200 bg-white"
    >
      <header className="flex flex-wrap items-center gap-2.5 border-b border-stone-100 px-4 py-3.5 sm:px-5">
        <h3 className="font-mono text-base font-semibold text-stone-900">{job.return_number}</h3>
        <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
          {isExchange ? <RefreshCw className="h-3.5 w-3.5" /> : <Undo2 className="h-3.5 w-3.5" />}
          {isExchange ? 'Exchange' : 'Collect'}
        </span>
        <span className="ml-auto text-xs text-stone-600">Order {job.order_number}</span>
      </header>
      <div className="space-y-4 px-4 py-4 sm:px-5">
        <div className="flex gap-3">
          <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-semibold text-stone-900">{job.customer_name ?? 'Customer'}</p>
            <p className="whitespace-pre-line break-words text-[13px] text-stone-700">
              {job.address ?? 'No address given'}
            </p>
          </div>
        </div>
        <ul aria-label="Items" className="divide-y divide-stone-100 border-y border-stone-100">
          {job.items.map((item) => (
            <li
              key={item.order_item_id}
              className="flex justify-between gap-3 py-2 text-[13px] text-stone-900"
            >
              <span className="min-w-0 break-words">{`${item.name} ${item.label}`.trim()}</span>
              <span className="shrink-0 font-semibold">× {item.quantity}</span>
            </li>
          ))}
          <li className="py-2 text-[13px] text-stone-600">
            What is wrong: {reasonOf(job.reason).label}
          </li>
        </ul>

        {job.is_done ? (
          <div className="flex items-center gap-3 rounded-xl bg-stone-50 px-4 py-3.5">
            <CircleCheck className="h-5 w-5 shrink-0 text-[#15803D]" aria-hidden="true" />
            <div>
              <p className="font-semibold text-[#14532D]">
                {isExchange ? 'Exchanged' : 'Collected'}
              </p>
              <p className="text-[13px] text-stone-600">
                {!isMissing && `Bring the item to ${shopName}. `}
                {job.done_at && formatTimestamp(job.done_at)}
              </p>
            </div>
          </div>
        ) : (
          <>
            <ol className="space-y-1.5 text-[13px] text-stone-700">
              {steps.map((step, index) => (
                <li key={step} className="flex gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#DCFCE7] text-[11px] font-bold text-[#14532D]">
                    {index + 1}
                  </span>
                  {step}
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap gap-2">
              {job.customer_phone && (
                <a href={`tel:${job.customer_phone}`} className={BUTTON}>
                  <Phone className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
                  Call
                </a>
              )}
              <button type="button" onClick={onDirections} className={BUTTON}>
                <Navigation className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
                Directions
              </button>
            </div>
            <form
              noValidate
              onSubmit={(event) => void handleFinish(event)}
              className="space-y-2.5 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] p-4"
            >
              <label className="block text-sm font-medium text-[#14532D]">
                Customer’s 4-digit return code
                <span className="mt-1.5 flex flex-wrap gap-2.5">
                  <input
                    id={`code-${job.id}`}
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={4}
                    value={code}
                    onChange={(e) => {
                      setCode(e.target.value.replace(/\D/g, ''));
                      setProblem('');
                    }}
                    className="h-12 w-32 rounded-xl border border-[#86EFAC] bg-white text-center font-mono text-xl font-semibold tracking-[0.3em] focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex h-12 grow items-center justify-center rounded-xl bg-[#15803D] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#166534] disabled:opacity-60"
                  >
                    {saving ? 'Checking…' : isExchange ? 'Exchanged' : 'I have the item'}
                  </button>
                </span>
              </label>
              <p className="text-xs text-stone-600">Ask for the code at the door.</p>
            </form>
          </>
        )}
        {problem && (
          <p role="alert" className="text-sm text-red-700">
            {problem}
          </p>
        )}
      </div>
    </article>
  );
}
