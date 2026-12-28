import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CircleX, Clock, LogOut } from 'lucide-react';

import { errorMessage } from '@/inventory/api';
import { GREEN, PLAIN } from '@/inventory/components/team/styles';
import { supabase } from '@/lib/supabase';

import {
  accountProblem,
  AccountState,
  EMPTY_SHOP,
  loadAccountState,
  sendApplication,
  shopProblem,
} from './accountApi';
import { ShopFields } from './ShopFields';
import { ShopReview } from './ShopReview';

interface ShopGateProps {
  userId: string;
  /** Tries to open the shop's dashboard again. */
  onRetry: () => void;
  onSignOut: () => void;
}

/** The shop page of someone who is signed in but has no open shop: a shop that waits for
 * approval, a customer, or the admin who approves the shops. */
export const ShopGate: React.FC<ShopGateProps> = ({ userId, onRetry, onSignOut }) => {
  const [state, setState] = useState<AccountState | null>(null);
  const [problem, setProblem] = useState('');
  const refresh = useCallback(
    () =>
      loadAccountState(userId).then(
        (loaded) => {
          setState(loaded);
          setProblem('');
        },
        (error) => setProblem(errorMessage(error))
      ),
    [userId]
  );
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const [editing, setEditing] = useState(false);

  const application = state?.application;
  const isAdmin = state?.role === 'admin';
  let content: React.ReactNode;
  if (!state) {
    content = problem ? (
      <div role="alert" className="text-center text-sm text-slate-700">
        <p className="mb-4">{problem}</p>
        <button type="button" onClick={() => void refresh()} className={PLAIN}>
          Try again
        </button>
      </div>
    ) : (
      <p role="status" className="text-center text-sm text-slate-600">
        Loading…
      </p>
    );
  } else if (isAdmin) {
    content = <ShopReview />;
  } else if (application && !editing) {
    const isRejected = application.status === 'rejected';
    const Icon = isRejected ? CircleX : Clock;
    content = (
      <div className="text-center">
        <span
          className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${
            isRejected ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'
          }`}
        >
          <Icon className="h-7 w-7" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-xl font-bold tracking-tight">
          {isRejected ? 'Your shop was not approved' : 'Waiting for approval'}
        </h1>
        <p className="mt-2 break-words text-sm text-slate-600">
          {isRejected
            ? application.reason || 'Check your details and send them again.'
            : `FreshCart is checking the details of ${application.shop.business_name}. Your shop opens here after approval.`}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          {!isRejected && (
            <button type="button" onClick={onRetry} className={GREEN}>
              Check again
            </button>
          )}
          <button
            type="button"
            onClick={() => setEditing(true)}
            className={isRejected ? GREEN : PLAIN}
          >
            {isRejected ? 'Fix and send again' : 'Change details'}
          </button>
        </div>
      </div>
    );
  } else {
    content = (
      <ApplicationForm
        userId={userId}
        state={state}
        onCancel={application ? () => setEditing(false) : undefined}
        onSent={async () => {
          await refresh();
          setEditing(false);
        }}
      />
    );
  }

  const width = isAdmin || (state && (!application || editing)) ? 'max-w-2xl' : 'max-w-md';
  return (
    <div className={`w-full ${width}`}>
      <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-8">{content}</div>
      <div className="mt-4 flex justify-center gap-6 text-[13px] font-medium text-slate-600">
        <a href="/" className="hover:text-[#14532D]">
          Go to the store
        </a>
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-1.5 hover:text-[#14532D]"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Sign out
        </button>
      </div>
    </div>
  );
};

const ApplicationForm: React.FC<{
  userId: string;
  state: AccountState;
  onSent: () => Promise<void>;
  onCancel?: () => void;
}> = ({ userId, state, onSent, onCancel }) => {
  const { application } = state;
  const [shop, setShop] = useState(
    () =>
      application?.shop ?? { ...EMPTY_SHOP, contact_name: state.name, contact_phone: state.phone }
  );
  const [licence, setLicence] = useState<File | null>(null);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  // An upload can fail after the shop was saved; the next try must not add it twice.
  const savedRef = useRef(!!application);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    const found = shopProblem(shop, licence);
    if (found) return setProblem(found);
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    try {
      const { data } = await supabase.auth.getSession();
      const email = data.session?.user.email ?? '';
      if (!savedRef.current) savedRef.current = !!(await loadAccountState(userId)).application;
      await sendApplication(userId, email, shop, licence!, savedRef.current);
      await onSent();
    } catch (error) {
      setProblem(accountProblem(error));
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight">
          {application ? 'Your shop’s details' : 'Register your shop'}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {application
            ? 'For safety, type the licence and tax numbers again and add the licence file.'
            : 'This account has no shop yet. FreshCart checks your details before your shop opens.'}
        </p>
      </div>
      <ShopFields
        shop={shop}
        licence={licence}
        disabled={saving}
        onChange={(values) => setShop((prev) => ({ ...prev, ...values }))}
        onLicence={setLicence}
      />
      {problem && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-800"
        >
          {problem}
        </p>
      )}
      <div className="flex flex-wrap gap-2.5">
        <button type="submit" disabled={saving} className={`${GREEN} flex-1`}>
          {saving ? 'Sending…' : 'Send for approval'}
        </button>
        {onCancel && (
          <button type="button" disabled={saving} onClick={onCancel} className={PLAIN}>
            Go back
          </button>
        )}
      </div>
    </form>
  );
};
