import React from 'react';

const RADIUS = 38;
const LENGTH = 2 * Math.PI * RADIUS;

/** How much of the loose stock this run packs, as a ring. */
export const SackGauge: React.FC<{ used: number; total: number }> = ({ used, total }) => {
  const isOver = used > total;
  const share = total > 0 ? Math.min(used / total, 1) : isOver ? 1 : 0;
  return (
    <div className="relative h-24 w-24 shrink-0">
      <svg viewBox="0 0 96 96" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="48" cy="48" r={RADIUS} fill="none" stroke="#E7E5E4" strokeWidth="8" />
        <circle
          cx="48"
          cy="48"
          r={RADIUS}
          fill="none"
          stroke={isOver ? '#DC2626' : '#15803D'}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={LENGTH}
          strokeDashoffset={LENGTH * (1 - share)}
          // A round end would still show a dot at 0.
          className={`transition-[stroke-dashoffset,stroke] duration-300 ease-out ${
            share === 0 ? 'opacity-0' : ''
          }`}
        />
      </svg>
      <p className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className={`font-display text-lg font-extrabold leading-none tabular-nums ${
            isOver ? 'text-red-700' : 'text-stone-900'
          }`}
        >
          {isOver ? 'Over' : `${Math.round(share * 100)}%`}
        </span>
        <span className="mt-1 text-[11px] font-semibold text-stone-600">packed</span>
      </p>
    </div>
  );
};
