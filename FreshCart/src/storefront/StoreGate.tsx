import { useCallback, useEffect, useRef, useState } from 'react';
import { Leaf } from 'lucide-react';

import { errorMessage } from '@/inventory/api';
import { GREEN, PLAIN } from '@/inventory/components/team/styles';
import { supabase } from '@/lib/supabase';

import App from './App';
import { ShopPicker } from './components/ShopPicker';
import { Account, loadAccount, signOut } from './data/account';
import { loadShops, ShopListing } from './data/shops';

/** The open shop, kept for this visit only: the next visit asks again. */
const CHOSEN_KEY = 'freshcart_shop_v1';

interface Session {
  userId: string;
  email: string;
}

interface StoreGateProps {
  /** Navigate to an app route (e.g. '/delivery'); provided by the native host. */
  onNavigate?: (path: string) => void;
}

function readChosen(userId: string): string | null {
  try {
    const [user, shop] = (window.sessionStorage.getItem(CHOSEN_KEY) ?? '').split(':');
    return user === userId && shop ? shop : null;
  } catch {
    return null;
  }
}

function saveChosen(userId: string, shopId: string) {
  try {
    window.sessionStorage.setItem(CHOSEN_KEY, `${userId}:${shopId}`);
  } catch {
    // It then asks again after a refresh.
  }
}

function Waiting({ children }: { children?: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#FAFAF9] px-6 text-center text-sm text-slate-600">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#15803D] text-white">
        <Leaf className="h-6 w-6" aria-hidden="true" />
      </span>
      {children ?? <p role="status">Opening FreshCart…</p>}
    </div>
  );
}

function SignedIn({ session, onNavigate }: { session: Session } & StoreGateProps) {
  const [loaded, setLoaded] = useState<{ account: Account; shops: ShopListing[] } | null>(null);
  const [problem, setProblem] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [chosenId, setChosenId] = useState(() => readChosen(session.userId));
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadAccount(session.userId, session.email), loadShops()]).then(
      ([account, shops]) => {
        if (cancelled) return;
        const isAdmin = account.role === 'admin';
        const mine = isAdmin ? shops : shops.filter((shop) => shop.isLinked);
        setLoaded({ account, shops });
        setChosenId((prev) =>
          mine.some((shop) => shop.id === prev)
            ? prev
            : mine.length === 1 && !isAdmin
              ? mine[0].id
              : null
        );
        setProblem('');
      },
      (error) => {
        if (!cancelled) setProblem(errorMessage(error));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [session, attempt]);

  const openPicker = useCallback(() => {
    setPicking(true);
    // A shop may have billed this customer meanwhile.
    setAttempt((prev) => prev + 1);
  }, []);
  const closePicker = useCallback(() => setPicking(false), []);
  const reloadAccount = useCallback(async () => {
    const account = await loadAccount(session.userId, session.email);
    setLoaded((prev) => prev && { ...prev, account });
  }, [session]);

  if (!loaded) {
    if (!problem) return <Waiting />;
    return (
      <Waiting>
        <p role="alert">{problem}</p>
        <div className="flex gap-2.5">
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
          <button type="button" onClick={signOut} className={PLAIN}>
            Sign out
          </button>
        </div>
      </Waiting>
    );
  }

  const { account, shops } = loaded;
  const isAdmin = account.role === 'admin';
  const shop = shops.find(({ id }) => id === chosenId) ?? null;
  // The admin starts with the products of every shop.
  const isOpen = !!shop || isAdmin;
  const showAll = () => {
    saveChosen(session.userId, '');
    setChosenId(null);
    setPicking(false);
    window.scrollTo(0, 0);
  };
  const pick = (picked: ShopListing) => {
    saveChosen(session.userId, picked.id);
    setLoaded({
      account,
      shops: isAdmin
        ? shops
        : shops.map((s) => (s.id === picked.id ? { ...s, isLinked: true } : s)),
    });
    setChosenId(picked.id);
    setPicking(false);
    window.scrollTo(0, 0);
  };

  return (
    <>
      {isOpen && (
        <App
          key={shop?.id ?? 'all'}
          account={account}
          shop={shop}
          onChangeShop={openPicker}
          onAccountChanged={reloadAccount}
          onNavigate={onNavigate}
        />
      )}
      {(picking || !isOpen) && (
        <ShopPicker
          shops={shops}
          current={shop ?? undefined}
          isOverStore={isOpen}
          onPickAll={isAdmin ? showAll : undefined}
          onPick={pick}
          onClose={closePicker}
        />
      )}
    </>
  );
}

/** Asks who the customer is and which of their shops to open, before the store itself. */
export default function StoreGate({ onNavigate }: StoreGateProps) {
  // undefined until it is known whether someone is signed in.
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const navigateRef = useRef(onNavigate);
  useEffect(() => {
    navigateRef.current = onNavigate;
  });

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      const user = next?.user;
      // Keeps the same object while the same person stays signed in.
      setSession((prev) =>
        user
          ? prev?.userId === user.id
            ? prev
            : { userId: user.id, email: user.email ?? '' }
          : null
      );
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session !== null) return;
    try {
      window.sessionStorage.removeItem(CHOSEN_KEY);
    } catch {
      // Nothing was kept then.
    }
    navigateRef.current?.('/login');
  }, [session]);

  return session ? (
    <SignedIn key={session.userId} session={session} onNavigate={onNavigate} />
  ) : (
    <Waiting />
  );
}
