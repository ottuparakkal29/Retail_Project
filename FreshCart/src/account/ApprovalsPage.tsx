import { useEffect, useState } from 'react';
import { ArrowLeft, Leaf, LogOut } from 'lucide-react';

import { errorMessage } from '@/inventory/api';
import { GREEN } from '@/inventory/components/team/styles';
import { supabase } from '@/lib/supabase';

import { loadAccountState } from './accountApi';
import { AdminApprovals } from './AdminApprovals';

/** The approvals page: only the admin gets in, everyone else goes where they belong. */
export function ApprovalsPage() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [problem, setProblem] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) return window.location.replace('/login');
      // Not awaited here: the sign-in code waits for this function to end.
      window.setTimeout(() =>
        loadAccountState(session.user.id).then(
          ({ role }) => (role === 'admin' ? setIsAdmin(true) : window.location.replace('/')),
          (error) => setProblem(errorMessage(error))
        )
      );
    });
    return () => data.subscription.unsubscribe();
  }, [attempt]);

  return (
    <div className="min-h-screen bg-[#FAFAF9] text-[#1C1917]">
      <header className="sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1320px] items-center justify-between gap-3 px-4 sm:px-6">
          <a href="/" className="flex items-center gap-2 rounded-lg" aria-label="FreshCart home">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#15803D] text-white">
              <Leaf className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="font-display text-xl font-bold tracking-tight">FreshCart</span>
          </a>
          <div className="flex items-center gap-2 text-[13px] font-semibold text-[#57534E]">
            <a
              href="/"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2.5 transition-colors hover:bg-[#F0FDF4] hover:text-[#15803D]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Home
            </a>
            <button
              type="button"
              onClick={() => void supabase.auth.signOut({ scope: 'local' })}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2.5 transition-colors hover:bg-[#FEF2F2] hover:text-[#DC2626]"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>
      </header>
      {isAdmin ? (
        <main>
          <AdminApprovals />
        </main>
      ) : (
        <div className="px-6 py-24 text-center text-sm text-[#57534E]">
          {problem ? (
            <div role="alert">
              <p className="mb-4">{problem}</p>
              <button
                type="button"
                onClick={() => {
                  setProblem('');
                  setAttempt(attempt + 1);
                }}
                className={GREEN}
              >
                Try again
              </button>
            </div>
          ) : (
            <p role="status">Opening approvals…</p>
          )}
        </div>
      )}
    </div>
  );
}
