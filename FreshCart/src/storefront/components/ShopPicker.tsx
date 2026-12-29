import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Bike, ChevronRight, LogOut, MapPin, Plus, Search, Store } from 'lucide-react';

import { DISTRICTS } from '@/account/accountApi';
import { useTaluks } from '@/account/useTaluks';
import { errorMessage } from '@/inventory/api';
import { count, INPUT, LABEL, PLAIN } from '@/inventory/components/team/styles';

import { signOut } from '../data/account';
import { addShop, placeOf, ShopListing } from '../data/shops';

const LEAVE_MS = 220;
/** Marks the browser history entry of this page, so that Back closes it. */
const HISTORY_KEY = 'freshcartShops';

interface ShopPickerProps {
  shops: ShopListing[];
  current?: ShopListing;
  /** The store is open behind this page; without it there is nothing to go back to. */
  isOverStore: boolean;
  /** For the admin, who sees the products of every shop and adds none. */
  onPickAll?: () => void;
  onPick: (shop: ShopListing) => void;
  /** Called when the page has finished sliding away. */
  onClose: () => void;
}

export function ShopPicker({
  shops,
  current,
  isOverStore,
  onPickAll,
  onPick,
  onClose,
}: ShopPickerProps) {
  const mine = shops.filter((shop) => shop.isLinked);
  const [finding, setFinding] = useState(isOverStore || mine.length === 0);
  const [searchText, setSearchText] = useState('');
  const [place, setPlace] = useState({ district: '', taluk: '', village: '' });
  const { taluks, problem: placeProblem, retry } = useTaluks(place.district);
  const [problem, setProblem] = useState('');
  const [addingId, setAddingId] = useState<string | null>(null);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const busy = useRef(false);
  const [leaving, setLeaving] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);

  // The browser's or phone's Back button closes this page instead of leaving the shop.
  useEffect(() => {
    if (!isOverStore) return;
    if (!window.history.state?.[HISTORY_KEY])
      window.history.pushState({ ...window.history.state, [HISTORY_KEY]: true }, '');
    const leave = () => setLeaving(true);
    window.addEventListener('popstate', leave);
    return () => window.removeEventListener('popstate', leave);
  }, [isOverStore]);

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(onClose, LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [leaving, onClose]);

  const goBack = useCallback(() => {
    setLeaving(true);
    if (window.history.state?.[HISTORY_KEY]) window.history.back();
  }, []);

  useEffect(() => {
    if (!isOverStore) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') goBack();
    };
    document.addEventListener('keydown', handleKeyDown);
    // The shop behind must not scroll along.
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    titleRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = before;
    };
  }, [isOverStore, goBack]);

  const closeStorePage = () => {
    if (window.history.state?.[HISTORY_KEY]) window.history.back();
  };
  const pick = (shop: ShopListing) => {
    if (busy.current) return;
    if (shop.id === current?.id) return goBack();
    const open = () => {
      onPick(shop);
      closeStorePage();
    };
    if (shop.isLinked || onPickAll) return open();
    busy.current = true;
    setAddingId(shop.id);
    setProblem('');
    addShop(shop.id).then(open, (error) => {
      busy.current = false;
      setAddingId(null);
      setProblem(errorMessage(error));
    });
  };

  const search = searchText.trim().toLowerCase();
  const inDistrict = shops.filter(
    (shop) =>
      !shop.isLinked &&
      (!place.district || shop.district === place.district) &&
      (!search || `${shop.name} ${shop.type} ${placeOf(shop)}`.toLowerCase().includes(search))
  );
  const isExact = (shop: ShopListing) =>
    (!place.taluk || shop.taluk === place.taluk) &&
    (!place.village || shop.village === place.village);
  const found = inDistrict.filter(isExact);
  // Some shops gave only their district, so the rest of it is never hidden.
  const nearby = inDistrict.filter((shop) => !isExact(shop));

  const list = (label: string, items: ShopListing[]) => (
    <ul aria-label={label} className="grid gap-2.5 sm:grid-cols-2">
      {items.map((shop) => (
        <li key={shop.id}>
          <button
            type="button"
            disabled={addingId !== null}
            onClick={() => pick(shop)}
            className="flex h-full w-full items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-3.5 text-left transition-colors hover:border-[#15803D] hover:bg-[#F0FDF4] disabled:opacity-60"
          >
            <span
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#14532D] font-display text-base font-bold text-white"
              aria-hidden="true"
            >
              {shop.name.trim().slice(0, 2).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block break-words text-[15px] font-semibold text-slate-900">
                {shop.name}
              </span>
              <span className="mt-0.5 flex items-start gap-1 text-[13px] text-slate-600">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#15803D]" aria-hidden="true" />
                {placeOf(shop)}
              </span>
              <span className="mt-0.5 block text-xs text-slate-500">
                {addingId === shop.id
                  ? 'Opening…'
                  : [
                      shop.type,
                      shop.productCount
                        ? count(shop.productCount, 'product')
                        : 'No products online yet',
                      shop.type === 'Manufacturer' && 'Full cartons and sacks only',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
              </span>
            </span>
            {shop.id === current?.id ? (
              <span className="shrink-0 rounded-full bg-[#ECFDF5] px-2.5 py-1 text-xs font-semibold text-[#15803D]">
                Open now
              </span>
            ) : (
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            )}
          </button>
        </li>
      ))}
    </ul>
  );

  const select = (
    label: string,
    key: keyof typeof place,
    all: string,
    options: string[],
    after: Partial<typeof place>
  ) => (
    <label className={LABEL}>
      {label}
      <select
        // Otherwise a screen reader reads out every choice as part of the label.
        aria-label={label}
        disabled={options.length === 0}
        value={place[key]}
        onChange={(e) => setPlace({ ...place, ...after, [key]: e.target.value })}
        className={`${INPUT} disabled:text-slate-500`}
      >
        <option value="">{all}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div
      role={isOverStore ? 'dialog' : undefined}
      aria-modal={isOverStore || undefined}
      aria-labelledby="shop-picker-title"
      className={
        isOverStore
          ? `fixed inset-0 z-50 overflow-y-auto overflow-x-hidden overscroll-contain bg-[#FAFAF9] ${
              leaving ? 'animate-page-leave pointer-events-none' : 'animate-page-enter'
            }`
          : 'min-h-screen bg-[#FAFAF9]'
      }
    >
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4">
          {isOverStore ? (
            <button
              type="button"
              onClick={goBack}
              className="-ml-2 inline-flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-emerald-50 hover:text-emerald-800"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Back to {current?.name ?? 'the store'}</span>
            </button>
          ) : (
            <>
              <span className="font-display text-xl font-bold tracking-tight text-slate-900">
                Fresh<span className="text-emerald-600">Cart</span>
              </span>
              <button
                type="button"
                onClick={signOut}
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[13px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign out
              </button>
            </>
          )}
        </div>
      </header>

      <main className="animate-rise-in mx-auto max-w-3xl px-4 pb-16 pt-6 sm:pt-8">
        <h1
          id="shop-picker-title"
          ref={titleRef}
          tabIndex={-1}
          className="text-2xl font-bold tracking-tight text-slate-900 focus:outline-none sm:text-3xl"
        >
          {isOverStore
            ? 'Shops'
            : mine.length > 0
              ? 'Which shop do you want to open?'
              : 'Choose your shop'}
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          {onPickAll
            ? 'Open a shop to see only its products.'
            : mine.length > 0
              ? 'You see only the products of the shop you open.'
              : 'Find a shop near you. You will then see its products. You can add more shops later.'}
        </p>
        {problem && (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-800"
          >
            {problem}
          </p>
        )}

        {onPickAll && current && (
          <button
            type="button"
            onClick={() => {
              onPickAll();
              closeStorePage();
            }}
            className={`${PLAIN} mt-5`}
          >
            <Store className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
            Show the products of all shops
          </button>
        )}
        {mine.length > 0 && (
          <section className="mt-6">
            <h2 className="mb-2.5 text-sm font-semibold text-slate-900">Your shops</h2>
            {list('Your shops', mine)}
          </section>
        )}

        {!finding ? (
          <button type="button" onClick={() => setFinding(true)} className={`${PLAIN} mt-5`}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add another shop
          </button>
        ) : (
          <section className="mt-7" aria-label="Find a shop">
            {mine.length > 0 && (
              <h2 className="text-sm font-semibold text-slate-900">Add another shop</h2>
            )}
            <div className="mt-3 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
              {select('District', 'district', 'All districts', DISTRICTS, {
                taluk: '',
                village: '',
              })}
              {select(
                'Taluk',
                'taluk',
                !place.district
                  ? 'Choose the district first'
                  : taluks || placeProblem
                    ? 'All taluks'
                    : 'Loading…',
                [...(taluks?.keys() ?? [])],
                { village: '' }
              )}
              {select(
                'Village',
                'village',
                place.taluk ? 'All villages' : 'Choose the taluk first',
                taluks?.get(place.taluk) ?? [],
                {}
              )}
              <div className="relative sm:col-span-3">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Search by shop name or place"
                  aria-label="Search shops"
                  className={`${INPUT.replace('mt-1.5 ', '').replace('px-3', 'pl-9 pr-3')}`}
                />
              </div>
              {placeProblem && (
                <p role="alert" className="text-[13px] text-red-700 sm:col-span-3">
                  {placeProblem}{' '}
                  <button type="button" onClick={retry} className="font-semibold underline">
                    Try again
                  </button>
                </p>
              )}
            </div>

            <div className="mt-5">
              {found.length > 0 ? (
                list('Shops found', found)
              ) : (
                <div
                  role="status"
                  className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white px-6 py-10 text-center text-sm text-slate-600"
                >
                  <Store className="mb-2.5 h-6 w-6 text-slate-400" aria-hidden="true" />
                  {search
                    ? `No ${mine.length > 0 ? 'other ' : ''}shops match “${searchText.trim()}” here.`
                    : `No ${mine.length > 0 ? 'other ' : ''}shops ${
                        place.district
                          ? `in ${place.village || place.taluk || place.district}`
                          : 'on FreshCart'
                      } yet.`}
                </div>
              )}
              {nearby.length > 0 && (
                <>
                  <h3 className="mb-2.5 mt-6 text-sm font-semibold text-slate-900">
                    Other shops in {place.district}
                  </h3>
                  {list(`Other shops in ${place.district}`, nearby)}
                </>
              )}
            </div>
          </section>
        )}

        {!isOverStore && (
          <a
            href="/delivery"
            className="mt-8 flex w-fit items-center gap-2 text-[13px] font-medium text-slate-600 transition-colors hover:text-[#14532D]"
          >
            <Bike className="h-4 w-4" aria-hidden="true" />I deliver for a shop
          </a>
        )}
      </main>
    </div>
  );
}
