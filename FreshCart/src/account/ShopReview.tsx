import React, { useCallback, useEffect, useRef, useState } from 'react';

import { errorMessage } from '@/inventory/api';
import { count, GREEN, INPUT, LABEL, PLAIN } from '@/inventory/components/team/styles';

import { licenceLink, loadApplications, reviewShop, ShopApplication } from './accountApi';

/** For the admin: the shops that wait for approval. */
export const ShopReview: React.FC = () => {
  // null until they have loaded.
  const [shops, setShops] = useState<ShopApplication[] | null>(null);
  const [problem, setProblem] = useState('');
  const refresh = useCallback(
    () =>
      loadApplications().then(
        (loaded) => {
          setShops(loaded);
          setProblem('');
        },
        (error) => setProblem(errorMessage(error))
      ),
    []
  );
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const waiting = shops?.filter((shop) => shop.approval_status === 'pending') ?? [];
  const open = (shops?.length ?? 0) - waiting.length;
  return (
    <div>
      <h1 className="text-xl font-bold tracking-tight">Shops to approve</h1>
      <p className="mt-1 text-sm text-slate-600">
        {shops ? `${waiting.length} waiting · ${count(open, 'shop')} open` : 'Loading…'}
      </p>
      {problem && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {problem}{' '}
          <button type="button" onClick={() => void refresh()} className="font-semibold underline">
            Try again
          </button>
        </p>
      )}
      {shops && waiting.length === 0 && (
        <p className="mt-6 rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">
          No shop is waiting.
        </p>
      )}
      <ul aria-label="Shops to approve" className="mt-5 space-y-3">
        {waiting.map((shop) => (
          <Application key={shop.id} shop={shop} onReviewed={refresh} />
        ))}
      </ul>
    </div>
  );
};

const Application: React.FC<{ shop: ShopApplication; onReviewed: () => Promise<void> }> = ({
  shop,
  onReviewed,
}) => {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const run = async (step: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setProblem('');
    try {
      await step();
    } catch (error) {
      setProblem(errorMessage(error));
    }
    busyRef.current = false;
    setBusy(false);
  };
  const review = (approve: boolean) =>
    run(async () => {
      await reviewShop(shop.id, approve, reason);
      await onReviewed();
    });
  const openLicence = () => {
    // Opened at the click, as browsers block a window that opens later.
    const page = window.open('', '_blank');
    void run(async () => {
      try {
        const link = await licenceLink(shop.license_document_path!);
        if (page) page.location.href = link;
        else window.location.assign(link);
      } catch (error) {
        page?.close();
        throw error;
      }
    });
  };

  const facts = [
    ['Owner', shop.contact_name],
    ['Phone', shop.contact_phone],
    ['Email', shop.contact_email],
    ['Address', [shop.address, shop.district].filter(Boolean).join(', ')],
    ['Licence number', shop.license_number],
    ['GST number', shop.gstin],
    ['FSSAI number', shop.fssai_number],
  ].filter(([, value]) => value);
  return (
    <li className="rounded-2xl border border-slate-200 p-4">
      <p className="break-words font-semibold">
        {shop.business_name}{' '}
        <span className="text-[13px] font-normal text-slate-500">{shop.business_type}</span>
      </p>
      <dl className="mt-2 grid gap-x-4 gap-y-1.5 text-[13px] sm:grid-cols-2">
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
      </dl>
      {shop.license_document_path ? (
        <button
          type="button"
          disabled={busy}
          onClick={openLicence}
          className="mt-3 text-[13px] font-semibold text-[#15803D] underline underline-offset-2"
        >
          Open the licence
        </button>
      ) : (
        <p className="mt-3 text-[13px] font-medium text-amber-800">No licence file was sent.</p>
      )}
      {rejecting && (
        <label className={`${LABEL} mt-3`}>
          What should the shop fix?
          <input
            type="text"
            maxLength={300}
            disabled={busy}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className={INPUT}
          />
        </label>
      )}
      {problem && (
        <p role="alert" className="mt-3 text-[13px] text-red-700">
          {problem}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2.5">
        {rejecting ? (
          <>
            <button
              type="button"
              disabled={busy || !reason.trim()}
              onClick={() => void review(false)}
              className="inline-flex h-11 items-center justify-center rounded-xl bg-red-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-red-800 disabled:opacity-50"
            >
              Send answer
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setRejecting(false);
                setReason('');
              }}
              className={PLAIN}
            >
              Go back
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => void review(true)}
              className={GREEN}
            >
              Approve
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setRejecting(true)}
              className={PLAIN}
            >
              Not approved
            </button>
          </>
        )}
      </div>
    </li>
  );
};
