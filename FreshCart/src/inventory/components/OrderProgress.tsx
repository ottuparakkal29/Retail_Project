import React from 'react';
import { Check, ClipboardList, House, Package, ShoppingBag, Store, Truck } from 'lucide-react';

import { Order, OrderStatus } from '@/lib/orders';

import { formatTimestamp } from '../utils/format';
import { OrderStep, stepTime } from '../utils/orderSteps';

const STEP_ICONS: Partial<Record<OrderStatus, typeof Check>> = {
  pending: ClipboardList,
  accepted: Store,
  preparing: Package,
  ready_for_pickup: ShoppingBag,
  out_for_delivery: Truck,
  delivered: House,
};

interface OrderProgressProps {
  order: Order;
  steps: OrderStep[];
  /** The step the order is at. */
  current: number;
  /** Shown for a step whose time was not saved. */
  noTimeText?: string;
  /** A soft pulse on the step the order is at. */
  pulse?: boolean;
}

/** The five steps on a line, which fills up smoothly as the order moves on. */
export const OrderProgress: React.FC<OrderProgressProps> = ({
  order,
  steps,
  current,
  noTimeText = '',
  pulse = false,
}) => (
  <ol
    aria-label="Order progress"
    className="grid grid-cols-5 border-t border-slate-200 px-1 py-5 sm:px-5"
  >
    {steps.map((step, index) => {
      // The last step has nothing after it, so reaching it finishes it.
      const done = index < current || current === steps.length - 1;
      const reached = index <= current;
      const isCurrent = reached && !done;
      const Icon = done ? Check : STEP_ICONS[step.status]!;
      const time = stepTime(order, step.status);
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
            {isCurrent && pulse && (
              <span
                aria-hidden
                className="absolute inset-0 rounded-full bg-emerald-400/50 motion-safe:animate-ping"
              />
            )}
            <span
              className={`relative flex h-8 w-8 items-center justify-center rounded-full border transition-colors duration-500 motion-reduce:transition-none ${
                reached
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-slate-300 bg-white text-slate-400'
              } ${isCurrent ? 'ring-4 ring-emerald-100' : ''}`}
            >
              <Icon className="h-4 w-4" />
            </span>
          </span>
          <span
            className={`mt-2.5 text-xs font-semibold ${reached ? 'text-slate-900' : 'text-slate-500'}`}
          >
            {step.label}
          </span>
          {reached && (time || noTimeText) && (
            <span className="mt-0.5 font-mono text-[11px] text-slate-600">
              {time ? formatTimestamp(time) : noTimeText}
            </span>
          )}
          <span className="mt-0.5 hidden text-[11px] text-slate-500 sm:block">{step.place}</span>
        </li>
      );
    })}
  </ol>
);
