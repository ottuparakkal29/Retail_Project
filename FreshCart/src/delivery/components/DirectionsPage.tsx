import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  CornerUpLeft,
  CornerUpRight,
  Flag,
  List,
  MapPin,
  RotateCw,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';

import {
  DeliveryOrder,
  directionsUrl,
  distanceKm,
  formatDistance,
  locationProblem,
  Place,
} from '@/lib/delivery';

import { formatMinutes, Turn } from '../route';
import { useRoute } from '../useRoute';

const LiveMap = lazy(() => import('./LiveMap'));

const ICONS: Record<Turn, typeof ArrowUp> = {
  start: ArrowUp,
  straight: ArrowUp,
  left: CornerUpLeft,
  right: CornerUpRight,
  'slight left': ArrowUpLeft,
  'slight right': ArrowUpRight,
  uturn: Undo2,
  roundabout: RotateCw,
  arrive: Flag,
};

const HISTORY_KEY = 'freshcartDirections';
const ARRIVED_KM = 0.04;
/** From here on the turn is spoken again, without the distance. */
const NEAR_M = 120;
const BAR_BUTTON =
  'inline-flex h-10 items-center gap-2 rounded-lg border border-stone-200 bg-white px-3 text-sm font-medium text-stone-800 hover:bg-stone-50';

const spoken = (metres: number) =>
  metres < 1000
    ? `${Math.max(50, Math.round(metres / 50) * 50)} metres`
    : `${(metres / 1000).toFixed(1)} kilometres`;

interface DirectionsPageProps {
  order: Pick<DeliveryOrder, 'customer_name' | 'address' | 'picked_up_at'>;
  shopName: string;
  shop: Place | null;
  home: Place | null;
  /** Resolves to an error message, or null when saved. */
  onStart: () => Promise<string | null>;
  onEnterCode: () => void;
  onClose: () => void;
}

/** Turn by turn to the shop, and after the pick up to the customer. */
export function DirectionsPage({
  order,
  shopName,
  shop,
  home,
  onStart,
  onEnterCode,
  onClose,
}: DirectionsPageProps) {
  const [chosen, setChosen] = useState<'shop' | 'home' | null>(null);
  const [me, setMe] = useState<{ place: Place; at: number } | null>(null);
  const [gpsProblem, setGpsProblem] = useState('');
  const [showSteps, setShowSteps] = useState(false);
  const [voice, setVoice] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveProblem, setSaveProblem] = useState('');
  const backRef = useRef<HTMLButtonElement>(null);

  const target = chosen ?? (order.picked_up_at ? 'home' : 'shop');
  const customer = order.customer_name ?? 'the customer';
  const name = target === 'shop' ? shopName : customer;
  const to = target === 'shop' ? shop : home;

  // Read here as well, because the way to the shop starts before anything is shared. This place
  // stays on the phone, except that the road service is asked for the way from it.
  useEffect(() => {
    if (!navigator.geolocation) {
      const timer = window.setTimeout(() => setGpsProblem(locationProblem(null)), 0);
      return () => window.clearTimeout(timer);
    }
    const watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        setMe({ place: { lat: coords.latitude, lng: coords.longitude }, at: Date.now() });
        setGpsProblem('');
      },
      (error) => setGpsProblem(locationProblem(error)),
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 30000 }
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, []);

  // Without GPS the way from the shop is still worth seeing.
  const from = me?.place ?? (gpsProblem && target === 'home' ? shop : null);
  const { route, position, failed } = useRoute(from, to, name);
  const arrived = me !== null && to !== null && distanceKm(me.place, to) < ARRIVED_KM;

  // Back closes this page and not the whole delivery page.
  useEffect(() => {
    if (!window.history.state?.[HISTORY_KEY])
      window.history.pushState({ ...window.history.state, [HISTORY_KEY]: true }, '');
    window.addEventListener('popstate', onClose);
    return () => window.removeEventListener('popstate', onClose);
  }, [onClose]);
  const close = useCallback(() => {
    if (window.history.state?.[HISTORY_KEY]) window.history.back();
    else onClose();
  }, [onClose]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [close]);

  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    backRef.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  // Each turn is spoken twice: when it becomes the next one, and shortly before it.
  const near = position !== null && position.metresToNext <= NEAR_M;
  const cue = !me
    ? ''
    : arrived
      ? `You have arrived at ${name}`
      : position
        ? `${near ? '' : 'In '}|${position.next.text}`
        : '';
  const cueMetres = useRef(0);
  useEffect(() => {
    cueMetres.current = position?.metresToNext ?? 0;
  }, [position]);
  useEffect(() => {
    if (!voice || !cue || !window.speechSynthesis) return;
    const [start, text] = cue.includes('|') ? cue.split('|') : ['', cue];
    const speech = new SpeechSynthesisUtterance(
      start ? `In ${spoken(cueMetres.current)}, ${text}` : text
    );
    speech.lang = 'en-IN';
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(speech);
    return () => window.speechSynthesis.cancel();
  }, [cue, voice]);

  const pickUp = async () => {
    setSaving(true);
    const problem = await onStart();
    setSaveProblem(problem ?? '');
    if (!problem) setChosen(null);
    setSaving(false);
  };

  const Icon = arrived ? MapPin : ICONS[position?.next.turn ?? 'straight'];
  let title = 'Finding where you are…';
  let detail = `To ${name}`;
  if (!to) {
    title = target === 'shop' ? 'The shop is not on the map yet' : 'No pin from the customer';
    detail =
      target === 'shop'
        ? 'The shop owner can set it on the Delivery Team page.'
        : 'Call them, or search for the written address.';
  } else if (arrived) {
    title = 'You have arrived';
    detail = name;
  } else if (position && me) {
    title = formatDistance(position.metresToNext / 1000);
    detail = position.next.text;
  } else if (position) {
    title = `From ${shopName}`;
    detail = `To ${name}`;
  } else if (failed) {
    title = 'The road could not be loaded';
    detail = 'Trying again. The line is straight for now.';
  } else if (from) {
    title = 'Finding the best road…';
  }

  const arrival =
    me && position
      ? new Date(me.at + position.secondsLeft * 1000).toLocaleTimeString('en-IN', {
          hour: 'numeric',
          minute: '2-digit',
        })
      : null;
  const figures = [
    { label: 'Distance', value: position ? formatDistance(position.metresLeft / 1000) : '–' },
    { label: 'Time', value: position ? formatMinutes(position.secondsLeft) : '–' },
    { label: 'Arrive', value: arrival ?? '–' },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Directions to ${name}`}
      className="animate-page-enter fixed inset-0 z-[70] flex h-dvh flex-col overflow-hidden bg-white"
    >
      <header className="z-10 bg-[#14532D] px-3 pb-3.5 pt-3 text-white shadow-md sm:px-5">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <button
            ref={backRef}
            type="button"
            onClick={close}
            aria-label="Close directions"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10 hover:bg-white/20"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#16A34A]">
            <Icon className="h-8 w-8" strokeWidth={2.5} aria-hidden="true" />
          </span>
          <div aria-live="polite" className="min-w-0 flex-1">
            <p className="text-xl font-bold leading-tight tabular-nums sm:text-2xl">{title}</p>
            <p className="line-clamp-2 break-words text-sm text-white/85">{detail}</p>
          </div>
        </div>
      </header>

      {gpsProblem && (
        <p role="alert" className="bg-red-50 px-4 py-2.5 text-[13px] text-red-800">
          {gpsProblem}
        </p>
      )}

      <div className="relative min-h-0 flex-1">
        <Suspense fallback={<div className="h-full bg-stone-100" />}>
          <LiveMap
            shop={shop}
            home={home}
            person={me?.place ?? null}
            homeLabel="Customer"
            personLabel="You"
            end={to}
            line={position?.line ?? null}
            follow
            className="h-full"
          >
            <button
              type="button"
              aria-pressed={voice}
              onClick={() => setVoice(!voice)}
              className={BAR_BUTTON}
            >
              {voice ? (
                <Volume2 className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
              ) : (
                <VolumeX className="h-4 w-4" aria-hidden="true" />
              )}
              Voice
            </button>
            {route && (
              <button
                type="button"
                aria-expanded={showSteps}
                onClick={() => setShowSteps(!showSteps)}
                className={`ml-auto ${BAR_BUTTON}`}
              >
                <List className="h-4 w-4" aria-hidden="true" />
                {showSteps ? 'Hide turns' : 'All turns'}
              </button>
            )}
          </LiveMap>
        </Suspense>
      </div>

      <footer className="z-10 border-t border-stone-200 bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-4px_16px_rgb(0_0_0/0.06)]">
        <div className="mx-auto max-w-6xl space-y-3">
          {showSteps && route && (
            <ol
              aria-label="All turns"
              className="no-scrollbar animate-rise-in max-h-[34dvh] divide-y divide-stone-100 overflow-y-auto overscroll-contain border-b border-stone-200"
            >
              {route.steps.map((step, index) => {
                const StepIcon = ICONS[step.turn];
                const passed = position !== null && step.at < position.next.at;
                return (
                  <li
                    key={index}
                    aria-current={step === position?.next ? 'step' : undefined}
                    className={`flex items-center gap-3 py-2.5 text-sm ${
                      passed
                        ? 'text-stone-400'
                        : step === position?.next
                          ? 'font-semibold text-[#14532D]'
                          : 'text-stone-800'
                    }`}
                  >
                    <StepIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 flex-1 break-words">{step.text}</span>
                    {index < route.steps.length - 1 && (
                      <span className="shrink-0 text-xs tabular-nums text-stone-500">
                        {formatDistance((route.steps[index + 1].at - step.at) / 1000)}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          )}

          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <dl className="grid grow grid-cols-3 gap-2 sm:flex sm:gap-8">
              {figures.map(({ label, value }) => (
                <div key={label}>
                  <dt className="text-xs text-stone-500">{label}</dt>
                  <dd className="whitespace-nowrap text-lg font-bold tabular-nums text-stone-900">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
            <div
              role="group"
              aria-label="Where to"
              className="grid w-full grid-cols-2 rounded-lg bg-stone-100 p-1 sm:w-auto"
            >
              {(['shop', 'home'] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={target === id}
                  onClick={() => setChosen(id)}
                  className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors ${
                    target === id ? 'bg-white text-[#14532D] shadow-xs' : 'text-stone-600'
                  }`}
                >
                  {id === 'shop' ? 'To shop' : 'To customer'}
                </button>
              ))}
            </div>
            {target === 'shop' && !order.picked_up_at ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void pickUp()}
                className="h-12 w-full rounded-xl bg-[#15803D] px-6 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-60 sm:w-auto"
              >
                {saving ? 'Saving…' : 'I have picked it up'}
              </button>
            ) : target === 'home' && order.picked_up_at ? (
              <button
                type="button"
                onClick={() => {
                  close();
                  onEnterCode();
                }}
                className="h-12 w-full rounded-xl bg-[#15803D] px-6 text-sm font-semibold text-white hover:bg-[#166534] sm:w-auto"
              >
                Enter customer’s code
              </button>
            ) : null}
          </div>
          {saveProblem && (
            <p role="alert" className="text-sm text-red-700">
              {saveProblem}
            </p>
          )}
          {target === 'home' && !home && (
            <a
              href={directionsUrl(null, order.address)}
              target="_blank"
              rel="noreferrer"
              className="block text-center text-sm font-medium text-[#15803D] underline"
            >
              Search the address in Google Maps
            </a>
          )}
          {position && (
            <p className="text-xs text-stone-500">The time does not include traffic jams.</p>
          )}
        </div>
      </footer>
    </div>
  );
}
