import { Banknote, Building2, CreditCard, LockKeyhole, Smartphone } from 'lucide-react';

import { Bill } from '@/lib/orders';

import { formatRupees } from '../../data/mockStoreData';
import { BillCard } from './BillCard';
import { CARD, CARD_TITLE, choice, ERROR, FOOTER, HEADING, META, PRIMARY, SCROLL } from './styles';

interface PaymentStepProps {
  pickup: boolean;
  tip: number;
  onTipChange: (tip: number) => void;
  needsChange: boolean;
  onNeedsChangeChange: (needsChange: boolean) => void;
  bill: Bill;
  couponCode: string | null;
  shopCount: number;
  problem: string;
  onPlaceOrder: () => void;
}

const TIPS = [0, 15, 25, 40];
export const CHANGE_NOTE = 500;

// Not connected to a payment company yet, so these cannot be chosen.
const ONLINE_METHODS = [
  { title: 'UPI Instant Pay', subtitle: 'GPay, PhonePe, Paytm, BHIM', Icon: Smartphone },
  { title: 'Credit / Debit Card', subtitle: 'Visa, Mastercard, RuPay', Icon: CreditCard },
  { title: 'Net Banking', subtitle: 'SBI, HDFC, Federal Bank, ICICI & more', Icon: Building2 },
];

export function PaymentStep({
  pickup,
  tip,
  onTipChange,
  needsChange,
  onNeedsChangeChange,
  bill,
  couponCode,
  shopCount,
  problem,
  onPlaceOrder,
}: PaymentStepProps) {
  const total = bill.total + tip;
  const option = (active: boolean) =>
    `rounded-[10px] border px-3 py-2 text-xs font-bold tabular-nums ${choice(active)} ${
      active ? 'text-[#15803D]' : 'text-[#4B5563]'
    }`;

  return (
    <>
      <div className={SCROLL}>
        {!pickup && (
          <section className={CARD}>
            <h3 className={CARD_TITLE}>Tip your delivery partner</h3>
            <p className={`mt-0.5 ${META}`}>Optional. It is added to the cash you pay.</p>
            <div role="radiogroup" aria-label="Tip" className="mt-2.5 flex gap-2">
              {TIPS.map((amount) => (
                <button
                  key={amount}
                  type="button"
                  role="radio"
                  aria-checked={tip === amount}
                  onClick={() => onTipChange(amount)}
                  className={option(tip === amount)}
                >
                  {amount === 0 ? 'None' : formatRupees(amount)}
                </button>
              ))}
            </div>
          </section>
        )}

        <h3 className={HEADING}>Choose Payment Method</h3>

        <div className="overflow-hidden rounded-[14px] border border-[#16A34A] bg-[#F0FDF4]">
          <div className="flex items-center gap-2.5 p-3.5">
            <Banknote className="h-5 w-5 shrink-0 text-[#15803D]" aria-hidden="true" />
            <div className="flex-1">
              <p className="text-sm font-bold text-[#111827]">
                {pickup ? 'Cash at the Shop' : 'Cash on Delivery'}
              </p>
              <p className={`mt-0.5 ${META}`}>
                {pickup ? 'Pay when you collect your order' : 'Pay cash at your doorstep'}
              </p>
            </div>
            <span className="rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-bold text-[#15803D]">
              Selected
            </span>
          </div>
          {total < CHANGE_NOTE && (
            <div
              role="radiogroup"
              aria-label="Cash"
              className="grid grid-cols-2 gap-2 border-t border-[#DCFCE7] bg-[#FAFAF9] p-3.5"
            >
              <button
                type="button"
                role="radio"
                aria-checked={!needsChange}
                onClick={() => onNeedsChangeChange(false)}
                className={option(!needsChange)}
              >
                Exact {formatRupees(total)}
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={needsChange}
                onClick={() => onNeedsChangeChange(true)}
                className={option(needsChange)}
              >
                Change for {formatRupees(CHANGE_NOTE)}
              </button>
            </div>
          )}
        </div>

        <ul className="space-y-3">
          {ONLINE_METHODS.map(({ title, subtitle, Icon }) => (
            <li key={title} className={`flex items-center gap-2.5 ${CARD} !bg-[#FAFAF9]`}>
              <Icon className="h-5 w-5 shrink-0 text-[#6B7280]" aria-hidden="true" />
              <div className="flex-1">
                <p className="text-sm font-bold text-[#4B5563]">{title}</p>
                <p className="mt-0.5 text-xs text-[#6B7280]">{subtitle}</p>
              </div>
              <span className="rounded-full bg-[#E5E7EB] px-2 py-0.5 text-[11px] font-bold text-[#4B5563]">
                Coming soon
              </span>
            </li>
          ))}
        </ul>

        <BillCard bill={bill} tip={tip} couponCode={couponCode} shopCount={shopCount} />
      </div>

      <div className={FOOTER}>
        {problem && (
          <p
            role="alert"
            className={`mb-2.5 rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] p-2.5 ${ERROR}`}
          >
            {problem}
          </p>
        )}
        <button type="button" onClick={onPlaceOrder} className={PRIMARY}>
          <LockKeyhole className="h-4 w-4" aria-hidden="true" />
          Place Order • {formatRupees(total)}
        </button>
        <p className="mt-2 text-center text-[11px] text-[#6B7280]">
          Nothing is charged now. You pay in cash.
        </p>
      </div>
    </>
  );
}
