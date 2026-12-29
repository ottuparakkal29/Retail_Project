import React, { useEffect, useRef, useState } from 'react';
import {
  Bike,
  ChevronRight,
  Eye,
  EyeOff,
  Factory,
  ShoppingBasket,
  Store,
  Truck,
  Warehouse,
} from 'lucide-react';

import { GREEN, INPUT, LABEL, PLAIN } from '@/inventory/components/team/styles';
import { normalisePhone } from '@/inventory/utils/format';
import { supabase } from '@/lib/supabase';
import { IMAGES } from '@/storefront/images';

import {
  accountProblem,
  BusinessType,
  EMPTY_SHOP,
  homeOf,
  licenceProblem,
  loadAccountState,
  MIN_PASSWORD_LENGTH,
  shopProblem,
  signIn,
  signUpCustomer,
  signUpShop,
  uploadLicence,
} from './accountApi';
import { ShopFields } from './ShopFields';

type Mode = 'login' | 'choose' | 'customer' | 'shop';

const TITLES: Record<Mode, { title: string; detail: string; button: string }> = {
  login: {
    title: 'Welcome back',
    detail: 'One login for customers and shops.',
    button: 'Sign in',
  },
  choose: {
    title: 'Who are you?',
    detail: 'Choose one, so that we ask only what we need.',
    button: '',
  },
  customer: {
    title: 'Customer sign up',
    detail: 'Order from your local shops and follow every order.',
    button: 'Create account',
  },
  shop: {
    title: 'Business sign up',
    detail: 'FreshCart checks your details before your business opens.',
    button: 'Send for approval',
  },
};
const PEOPLE: {
  /** null for a customer. */
  type: BusinessType | null;
  label: string;
  detail: string;
  Icon: typeof Store;
}[] = [
  { type: null, label: 'Customer', detail: 'I buy for my home', Icon: ShoppingBasket },
  { type: 'Retailer', label: 'Retailer', detail: 'I sell to customers', Icon: Store },
  { type: 'Wholesaler', label: 'Wholesaler', detail: 'I sell to shops', Icon: Warehouse },
  { type: 'Distributor', label: 'Distributor', detail: 'I supply shops in my area', Icon: Truck },
  { type: 'Manufacturer', label: 'Manufacturer', detail: 'I make the products', Icon: Factory },
];
const LINK = 'font-semibold text-[#15803D] underline-offset-2 hover:underline';

/** The page can be opened on a form, e.g. /login?new=shop. */
function firstMode(): Mode {
  const wanted = new URLSearchParams(window.location.search).get('new');
  return wanted === 'shop' || wanted === 'customer' || wanted === 'choose' ? wanted : 'login';
}

const goHome = async (userId: string) =>
  window.location.assign(homeOf(await loadAccountState(userId)));

export function LoginPage() {
  const [mode, setMode] = useState<Mode>(firstMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [customer, setCustomer] = useState({ name: '', phone: '', address: '' });
  const [shop, setShop] = useState(EMPTY_SHOP);
  const [licence, setLicence] = useState<File | null>(null);
  const [problem, setProblem] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const busyRef = useRef(false);
  /** Signed in already when the page opened. */
  const [current, setCurrent] = useState<{ id: string; email: string } | null>(null);
  /** The account is made, but its licence is not uploaded yet. */
  const [unfinished, setUnfinished] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void supabase.auth.getSession().then(({ data }) => {
      const user = data.session?.user;
      if (user && !cancelled && !busyRef.current)
        setCurrent({ id: user.id, email: user.email ?? '' });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const change = (next: Mode) => {
    setMode(next);
    setProblem('');
    setNotice('');
  };

  /** Runs one step at a time and shows what went wrong. */
  const run = async (step: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setProblem('');
    setNotice('');
    try {
      await step();
    } catch (error) {
      setProblem(accountProblem(error));
    }
    busyRef.current = false;
    setBusy(false);
  };

  const findProblem = (): string => {
    if (mode === 'customer') {
      if (customer.name.trim().length < 2) return 'Enter your name.';
      if (!normalisePhone(customer.phone)) return 'Enter a 10-digit phone number.';
    }
    if (mode === 'shop') {
      const found = shopProblem(shop) || licenceProblem(licence);
      if (found) return found;
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return 'Enter your email address.';
    if (!password) return 'Enter your password.';
    if (mode !== 'login' && password.length < MIN_PASSWORD_LENGTH)
      return `Use a password of at least ${MIN_PASSWORD_LENGTH} characters.`;
    return '';
  };

  const finishShop = async (userId: string) => {
    try {
      await uploadLicence(userId, licence!);
    } catch (error) {
      setUnfinished(userId);
      throw error;
    }
    await goHome(userId);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const found = findProblem();
    if (found) return setProblem(found);
    void run(async () => {
      if (mode === 'login') return goHome(await signIn(email, password));
      const userId =
        mode === 'customer'
          ? await signUpCustomer(customer, email, password)
          : await signUpShop(shop, email, password);
      if (!userId) {
        setMode('login');
        setNotice('Check your email to confirm your account, then sign in here.');
        return;
      }
      if (mode === 'shop') await finishShop(userId);
      else await goHome(userId);
    });
  };

  const { title, detail, button } = TITLES[mode];
  const isShop = mode === 'shop';
  const message = (problem || notice) && (
    <p
      role={problem ? 'alert' : 'status'}
      className={`rounded-xl border px-3 py-2.5 text-[13px] ${
        problem
          ? 'border-red-200 bg-red-50 text-red-800'
          : 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
      }`}
    >
      {problem || notice}
    </p>
  );

  let content: React.ReactNode;
  if (unfinished) {
    content = (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Almost done</h1>
        <p className="text-sm text-slate-600">
          Your account is ready, but your licence file did not upload. Try again, or choose another
          file.
        </p>
        <input
          type="file"
          aria-label="Licence photo or PDF"
          accept="image/*,application/pdf"
          disabled={busy}
          onChange={(e) => setLicence(e.target.files?.[0] ?? licence)}
          className="block w-full text-sm text-slate-700"
        />
        {message}
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            const found = shopProblem(shop) || licenceProblem(licence);
            if (found) setProblem(found);
            else void run(() => finishShop(unfinished));
          }}
          className={`${GREEN} w-full`}
        >
          {busy ? 'Uploading…' : 'Upload licence'}
        </button>
      </div>
    );
  } else if (current) {
    content = (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">You are signed in</h1>
        <p className="break-words text-sm text-slate-600">as {current.email}</p>
        {message}
        <button
          type="button"
          disabled={busy}
          onClick={() => void run(() => goHome(current.id))}
          className={`${GREEN} w-full`}
        >
          Continue
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            // Only this device is signed out, even when offline.
            void supabase.auth.signOut({ scope: 'local' });
            setCurrent(null);
          }}
          className={`${PLAIN} w-full`}
        >
          Use another account
        </button>
      </div>
    );
  } else {
    content = (
      <>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
        <p className="mt-1.5 text-sm text-slate-600">{detail}</p>
        {mode === 'choose' && (
          <ul className="mt-5 space-y-2.5">
            {PEOPLE.map(({ type, label, detail: about, Icon }) => (
              <li key={label}>
                <button
                  type="button"
                  onClick={() => {
                    if (type) setShop((prev) => ({ ...prev, business_type: type }));
                    change(type ? 'shop' : 'customer');
                  }}
                  className="flex w-full items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-3 text-left transition-colors hover:border-[#15803D] hover:bg-[#F0FDF4]"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F0FDF4] text-[#15803D]">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold text-slate-900">{label}</span>
                    <span className="block text-[13px] text-slate-600">{about}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {mode !== 'choose' && (
          <form noValidate onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'customer' && (
              <>
                <label className={LABEL}>
                  Your name
                  <input
                    type="text"
                    autoComplete="name"
                    maxLength={100}
                    disabled={busy}
                    value={customer.name}
                    onChange={(e) => setCustomer({ ...customer, name: e.target.value })}
                    className={INPUT}
                  />
                </label>
                <label className={LABEL}>
                  Phone number
                  <input
                    type="tel"
                    autoComplete="tel"
                    disabled={busy}
                    value={customer.phone}
                    onChange={(e) => setCustomer({ ...customer, phone: e.target.value })}
                    className={INPUT}
                  />
                </label>
                <label className={LABEL}>
                  Address <span className="font-normal text-slate-500">(optional)</span>
                  <input
                    type="text"
                    autoComplete="street-address"
                    maxLength={300}
                    disabled={busy}
                    value={customer.address}
                    onChange={(e) => setCustomer({ ...customer, address: e.target.value })}
                    className={INPUT}
                  />
                </label>
              </>
            )}
            {isShop && (
              <>
                <ShopFields
                  shop={shop}
                  licence={licence}
                  disabled={busy}
                  onChange={(values) => setShop((prev) => ({ ...prev, ...values }))}
                  onLicence={setLicence}
                />
                <p className="pt-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Your login
                </p>
              </>
            )}
            <div className={isShop ? 'grid gap-x-3 gap-y-4 sm:grid-cols-2' : 'space-y-4'}>
              <label className={LABEL}>
                Email
                <input
                  type="email"
                  autoComplete="email"
                  disabled={busy}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={INPUT}
                />
              </label>
              <div>
                <label htmlFor="login-password" className={LABEL}>
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    disabled={busy}
                    value={password}
                    placeholder={
                      mode === 'login' ? undefined : `At least ${MIN_PASSWORD_LENGTH} characters`
                    }
                    onChange={(e) => setPassword(e.target.value)}
                    className={`${INPUT} pr-11`}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute bottom-0 right-0 flex h-11 w-11 items-center justify-center text-slate-500 hover:text-slate-800"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            </div>
            {message}
            <button type="submit" disabled={busy} className={`${GREEN} w-full`}>
              {busy ? 'Please wait…' : button}
            </button>
          </form>
        )}
        <p className="mt-5 text-center text-sm text-slate-600">
          {mode === 'login' ? (
            <>
              New here?{' '}
              <button type="button" onClick={() => change('choose')} className={LINK}>
                Create an account
              </button>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <button type="button" onClick={() => change('login')} className={LINK}>
                Sign in
              </button>
              {(mode === 'customer' || isShop) && (
                <button
                  type="button"
                  onClick={() => change('choose')}
                  className={`${LINK} mx-auto mt-2 block`}
                >
                  {isShop ? 'I am a customer' : 'I have a business'}
                </button>
              )}
            </>
          )}
        </p>
      </>
    );
  }

  return (
    <main className="inventory-app flex min-h-screen items-center justify-center bg-[#FAFAF9] p-3 text-slate-900 sm:p-6">
      <div
        className={`animate-rise-in grid w-full max-w-md overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-[0_24px_60px_-24px_rgb(20_83_45/0.28)] ${
          isShop ? 'md:max-w-2xl' : 'md:max-w-[920px] md:grid-cols-2'
        }`}
      >
        {!isShop && (
          <div className="relative hidden bg-[#F9FBF4] md:block">
            <img
              src={IMAGES.heroBasket}
              alt=""
              className="absolute inset-0 h-full w-full object-cover"
            />
          </div>
        )}
        <div className="flex min-w-0 flex-col justify-center px-5 py-6 sm:px-9 md:py-10">
          <div className="mb-6 flex items-center justify-between gap-3">
            <span className="font-display text-xl font-bold tracking-tight">
              Fresh<span className="text-emerald-600">Cart</span>
            </span>
            <a
              href="/delivery"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-600 transition-colors hover:text-[#14532D]"
            >
              <Bike className="h-4 w-4" aria-hidden="true" />I deliver for a shop
            </a>
          </div>
          {content}
        </div>
      </div>
    </main>
  );
}
