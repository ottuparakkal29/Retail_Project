import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LogOut } from 'lucide-react';

import { errorMessage } from '@/inventory/api';
import { GREEN, PLAIN } from '@/inventory/components/team/styles';
import { supabase } from '@/lib/supabase';

import {
  accountProblem,
  AccountState,
  EMPTY_SHOP,
  licenceProblem,
  loadAccountState,
  sendApplication,
  shopProblem,
} from './accountApi';
import { BusinessProfile } from './BusinessProfile';
import { ShopFields } from './ShopFields';

interface ShopGateProps {
  userId: string;
  /** Tries to open the shop's dashboard again. */
  onRetry: () => void;
  onSignOut: () => void;
}

/** The shop page of someone who is signed in but has no open shop: a shop that waits for
 * approval, a customer, or the admin, whose page is another one. */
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
  const application = state?.application;
  const isAdmin = state?.role === 'admin';
  useEffect(() => {
    if (isAdmin) window.location.replace('/approvals');
  }, [isAdmin]);
  let content: React.ReactNode;
  if (!state || isAdmin) {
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
  } else if (!application) {
    content = <ApplicationForm userId={userId} state={state} onSent={refresh} />;
  }

  const links = (
    <div className="flex justify-center gap-6 text-[13px] font-medium text-slate-600">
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
  );
  if (application && !isAdmin)
    return (
      <div className="w-full self-start pb-10 pt-2 sm:px-2">
        <div className="mx-auto mb-5 flex max-w-[1320px] flex-wrap items-center justify-between gap-3">
          <span className="font-display text-xl font-bold tracking-tight">
            Fresh<span className="text-emerald-600">Cart</span>
          </span>
          {links}
        </div>
        <BusinessProfile userId={userId} onApproved={onRetry} />
      </div>
    );
  return (
    <div className={`w-full space-y-4 ${state && !isAdmin ? 'max-w-2xl' : 'max-w-md'}`}>
      <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-8">{content}</div>
      {links}
    </div>
  );
};

const ApplicationForm: React.FC<{
  userId: string;
  state: AccountState;
  onSent: () => Promise<void>;
}> = ({ userId, state, onSent }) => {
  const [shop, setShop] = useState(() => ({
    ...EMPTY_SHOP,
    contact_name: state.name,
    contact_phone: state.phone,
  }));
  const [licence, setLicence] = useState<File | null>(null);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  // An upload can fail after the shop was saved; the next try must not add it twice.
  const savedRef = useRef(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    const found = shopProblem(shop) || licenceProblem(licence);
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
        <h1 className="text-xl font-bold tracking-tight">Register your shop</h1>
        <p className="mt-1 text-sm text-slate-600">
          This account has no shop yet. FreshCart checks your details before your shop opens.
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
      <button type="submit" disabled={saving} className={`${GREEN} w-full`}>
        {saving ? 'Sending…' : 'Send for approval'}
      </button>
    </form>
  );
};
