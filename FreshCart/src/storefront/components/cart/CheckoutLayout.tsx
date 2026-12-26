import { ReactNode } from 'react';
import { ShieldCheck, Sparkles } from 'lucide-react';

import { Bill } from '@/lib/orders';

import { formatRupees } from '../../data/mockStoreData';
import type { BagItem } from './BagStep';
import { BillLines } from './BillLines';
import { ERROR, HEADING, PRIMARY, SCROLL_BAR } from './styles';

export interface Summary {
  items: BagItem[];
  bill: Bill;
  tip: number;
  couponCode: string | null;
  shopCount: number;
  pickup: boolean;
}

interface CheckoutLayoutProps {
  summary: Summary;
  problem: string;
  action: ReactNode;
  onAction: () => void;
  footnote: string;
  children: ReactNode;
}

/**
 * The step on the left and the order summary on the right. On a phone the summary comes after the
 * step, and the button stays at the bottom of the screen.
 */
export function CheckoutLayout({
  summary: { items, bill, tip, couponCode, shopCount, pickup },
  problem,
  action,
  onAction,
  footnote,
  children,
}: CheckoutLayoutProps) {
  const units = items.reduce((sum, item) => sum + item.quantity, 0);
  return (
    <div
      className={`min-h-0 flex-1 overflow-y-auto min-[900px]:grid min-[900px]:grid-cols-[minmax(0,1fr)_338px] min-[900px]:grid-rows-[minmax(0,1fr)] min-[900px]:overflow-hidden ${SCROLL_BAR}`}
    >
      <div
        className={`space-y-3 p-4 min-[900px]:overflow-y-auto min-[900px]:px-[22px] min-[900px]:py-6 ${SCROLL_BAR}`}
      >
        {children}
      </div>

      {/* "contents" lets the button stick to the bottom of the whole step on a phone. */}
      <div className="contents min-[900px]:flex min-[900px]:min-h-0 min-[900px]:flex-col min-[900px]:border-l min-[900px]:border-[#E5E7EB] min-[900px]:bg-white">
        <section
          aria-label="Order summary"
          className={`mx-4 mb-4 rounded-[14px] border border-[#E5E7EB] bg-white p-4 min-[900px]:m-0 min-[900px]:min-h-0 min-[900px]:flex-1 min-[900px]:overflow-y-auto min-[900px]:rounded-none min-[900px]:border-0 min-[900px]:px-5 min-[900px]:py-[22px] ${SCROLL_BAR}`}
        >
          <div className="flex items-center justify-between">
            <h3 className={HEADING}>Order Summary</h3>
            <span className="text-xs text-[#4B5563]">
              {units} {units === 1 ? 'item' : 'items'}
            </span>
          </div>
          <ul className="mt-3 space-y-2 border-b border-[#E5E7EB] pb-4 text-xs text-[#4B5563]">
            {items.map(({ product, variant, quantity, linePrice }) => (
              <li key={variant.id} className="flex justify-between gap-3">
                <span className="min-w-0 break-words">
                  {quantity} × {product.name} ({variant.label})
                </span>
                <span className="font-semibold tabular-nums text-[#111827]">
                  {formatRupees(linePrice)}
                </span>
              </li>
            ))}
          </ul>
          <div className="border-b border-[#E5E7EB] py-4">
            <BillLines
              {...bill}
              delivery={pickup ? null : bill.delivery}
              tip={tip}
              couponCode={couponCode}
              shopCount={shopCount}
            />
          </div>
          <p className="flex items-center justify-between pt-3.5 text-[15px] font-bold text-[#111827]">
            To Pay
            <span className="text-xl tabular-nums">{formatRupees(bill.total + tip)}</span>
          </p>
          {bill.saved > 0 && (
            <p className="mt-3 flex items-center gap-2 rounded-[10px] bg-[#ECFDF5] px-3 py-2 text-xs font-semibold text-[#14532D]">
              <Sparkles className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
              Saving {formatRupees(bill.saved)} on this order
            </p>
          )}
        </section>

        <div className="sticky bottom-0 border-t border-[#E5E7EB] bg-white px-4 py-3 min-[900px]:static min-[900px]:border-0 min-[900px]:px-5 min-[900px]:pb-[18px] min-[900px]:pt-2">
          {problem && (
            <p
              role="alert"
              className={`mb-2.5 rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] p-2.5 ${ERROR}`}
            >
              {problem}
            </p>
          )}
          <button type="button" onClick={onAction} className={PRIMARY}>
            {action}
          </button>
          <p className="mt-2.5 flex items-center justify-center gap-1.5 text-[11px] text-[#6B7280]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
            {footnote}
          </p>
        </div>
      </div>
    </div>
  );
}
