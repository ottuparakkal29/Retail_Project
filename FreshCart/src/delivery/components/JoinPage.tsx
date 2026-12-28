import { ArrowLeft, KeyRound, LogOut, MapPinned, Volume2, Wallet } from 'lucide-react';

import { IMAGES } from '@/storefront/images';

import { JoinForm } from './JoinForm';

const POINTS = [
  { Icon: MapPinned, text: 'Live map' },
  { Icon: Volume2, text: 'Voice directions' },
  { Icon: Wallet, text: 'Daily earnings' },
];
const LINK =
  'inline-flex items-center gap-1.5 rounded-md py-1 text-[13px] font-medium text-stone-600 transition-colors hover:text-[#14532D]';

interface JoinPageProps {
  onJoined: (staffId: string) => Promise<void>;
  onSignOut: () => void;
}

/** For someone who is signed in but not yet in any shop's team. */
export function JoinPage({ onJoined, onSignOut }: JoinPageProps) {
  return (
    <main className="flex min-h-screen items-center justify-center p-3 sm:p-6">
      <div className="animate-rise-in grid w-full max-w-md overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-[0_24px_60px_-24px_rgb(20_83_45/0.28)] md:max-w-[920px] md:grid-cols-[5fr_6fr]">
        <div className="flex flex-col bg-[#14532D]">
          {/* Wide on a phone; on a larger screen it is tall and shows the rider. */}
          <img
            src={IMAGES.deliveryRider}
            alt=""
            className="aspect-[3/2] w-full bg-[#F0FDF4] object-cover md:aspect-auto md:h-0 md:min-h-[360px] md:grow md:object-[64%_50%]"
          />
          <div className="px-5 py-4 text-white md:px-7 md:py-6">
            <p className="text-lg font-bold tracking-tight md:text-xl">
              Deliver for your local shops
            </p>
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-[#DCFCE7]">
              {POINTS.map(({ Icon, text }) => (
                <li key={text} className="inline-flex items-center gap-1.5">
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {text}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="flex min-w-0 flex-col justify-center px-5 py-6 sm:px-9 md:py-10">
          <span className="hidden h-11 w-11 items-center justify-center rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] md:flex">
            <KeyRound className="h-5 w-5" aria-hidden="true" />
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 md:mt-5 md:text-[28px]">
            Delivery Partner Access
          </h1>
          <p className="mb-6 mt-2 text-sm leading-relaxed text-stone-600">
            Enter the 6-digit code from your FreshCart shop owner to see your deliveries and start
            live tracking. Each code works once.
          </p>
          <JoinForm onJoined={onJoined} />
          <div className="mt-6 flex items-center justify-between border-t border-stone-100 pt-4">
            <a href="/" className={LINK}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to store
            </a>
            <button type="button" onClick={onSignOut} className={LINK}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
