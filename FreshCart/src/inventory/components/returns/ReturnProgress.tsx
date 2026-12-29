import React from 'react';
import { BadgeIndianRupee, Check, ClipboardList, PackageCheck, RefreshCw } from 'lucide-react';

import { ReturnKind, ReturnStatus, ReturnStep } from '@/lib/returns';

import { formatTimestamp } from '../../utils/format';

const ICONS: Partial<Record<ReturnStatus, typeof Check>> = {
  requested: ClipboardList,
  approved: Check,
  collected: PackageCheck,
};

interface ReturnProgressProps {
  steps: ReturnStep[];
  status: ReturnStatus;
  kind: ReturnKind;
  times: Partial<Record<ReturnStatus, string>>;
}

/** Like the progress of an order: the line fills up and the current step beats. */
export const ReturnProgress: React.FC<ReturnProgressProps> = ({ steps, status, kind, times }) => {
  const current = steps.findIndex((step) => step.status === status);
  const finished = current === steps.length - 1;
  return (
    <ol
      aria-label="Return progress"
      style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
      className="grid"
    >
      {steps.map((step, index) => {
        const reached = index <= current;
        const done = index < current || finished;
        const isCurrent = reached && !done;
        const LastIcon = kind === 'refund' ? BadgeIndianRupee : RefreshCw;
        const Icon = done ? Check : (ICONS[step.status] ?? LastIcon);
        const time = times[step.status];
        return (
          <li
            key={step.status}
            aria-current={index === current ? 'step' : undefined}
            className="relative flex flex-col items-center px-0.5 text-center"
          >
            {index > 0 && (
              <span
                aria-hidden
                className="absolute right-1/2 top-4 h-0.5 w-full -translate-y-1/2 bg-slate-200"
              >
                <span
                  style={{ transitionDelay: `${index * 120}ms` }}
                  className={`block h-full origin-left bg-emerald-600 transition-transform duration-500 ease-out motion-reduce:transition-none ${
                    reached ? 'scale-x-100 starting:scale-x-0' : 'scale-x-0'
                  }`}
                />
              </span>
            )}
            <span className="relative z-10 h-8 w-8">
              {isCurrent && (
                <span
                  aria-hidden
                  className="absolute inset-0 animate-heartbeat-ring rounded-full bg-emerald-500"
                />
              )}
              <span
                className={`relative flex h-8 w-8 items-center justify-center rounded-full border transition-colors duration-500 motion-reduce:transition-none ${
                  reached
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-slate-300 bg-white text-slate-400'
                } ${isCurrent ? 'animate-heartbeat ring-4 ring-emerald-100' : ''}`}
              >
                <Icon className="h-4 w-4" />
              </span>
            </span>
            <span
              className={`mt-2.5 text-xs font-semibold ${reached ? 'text-slate-900' : 'text-slate-500'}`}
            >
              {step.label}
            </span>
            {reached && time && (
              <span className="mt-0.5 text-[11px] tabular-nums text-slate-600">
                {formatTimestamp(time)}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
};
