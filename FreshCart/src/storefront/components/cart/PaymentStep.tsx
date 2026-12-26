import { Banknote, Building2, CreditCard, LockKeyhole, MapPin, Smartphone } from 'lucide-react';

import { formatRupees } from '../../data/mockStoreData';
import { CheckoutLayout, Summary } from './CheckoutLayout';
import { CARD, CARD_TITLE, choice, HEADING, META } from './styles';

interface PaymentStepProps {
  summary: Summary;
  /** Where the order goes and when, from the step before. */
  destination: { label: string; detail: string };
  onChangeDestination: () => void;
  onTipChange: (tip: number) => void;
  needsChange: boolean;
  onNeedsChangeChange: (needsChange: boolean) => void;
  problem: string;
  onPlaceOrder: () => void;
}

const TIPS = [0, 15, 25, 40];
export const CHANGE_NOTE = 500;

// Not connected to a payment company yet, so these cannot be chosen.
const ONLINE_METHODS = [
  {
    title: 'UPI Instant Pay',
    subtitle: 'GPay, PhonePe, Paytm, BHIM or any UPI ID',
    Icon: Smartphone,
  },
  { title: 'Credit / Debit Card', subtitle: 'Visa, Mastercard, RuPay', Icon: CreditCard },
  { title: 'Net Banking', subtitle: 'SBI, HDFC, Federal Bank, ICICI & more', Icon: Building2 },
];

const ICON_TILE =
  'flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[10px] text-[#15803D]';
const BADGE = 'shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold';

export function PaymentStep({
  summary,
  destination,
  onChangeDestination,
  onTipChange,
  needsChange,
  onNeedsChangeChange,
  problem,
  onPlaceOrder,
}: PaymentStepProps) {
  const { bill, tip, pickup } = summary;
  const total = bill.total + tip;
  const option = (active: boolean) =>
    `h-9 rounded-[9px] border px-3 text-xs font-semibold tabular-nums ${choice(active)} ${
      active ? 'text-[#15803D]' : 'text-[#4B5563]'
    }`;

  return (
    <CheckoutLayout
      summary={summary}
      problem={problem}
      action={
        <>
          <LockKeyhole className="h-4 w-4" aria-hidden="true" />
          Place Order • {formatRupees(total)}
        </>
      }
      onAction={onPlaceOrder}
      footnote={`Nothing is charged now · Pay cash ${pickup ? 'at the shop' : 'on delivery'}`}
    >
      <div className={`flex items-center gap-2.5 ${CARD} !py-2.5`}>
        <MapPin className="h-4 w-4 shrink-0 text-[#15803D]" aria-hidden="true" />
        <p className={`min-w-0 flex-1 truncate ${META}`}>
          <b className="font-bold text-[#111827]">{destination.label}:</b> {destination.detail}
        </p>
        <button
          type="button"
          onClick={onChangeDestination}
          className="-my-1 py-1 text-xs font-bold text-[#15803D] hover:underline"
        >
          Change
        </button>
      </div>

      {!pickup && (
        <section className={`!mt-[18px] flex flex-wrap items-center justify-between gap-3 ${CARD}`}>
          <div>
            <h3 className="font-sans text-[13px] font-semibold text-[#111827]">
              Tip your delivery partner
            </h3>
            <p className={`mt-0.5 ${META}`}>Optional. Added to the cash you pay.</p>
          </div>
          <div role="radiogroup" aria-label="Tip" className="flex gap-1.5">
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

      <h3 className={`pt-2 ${HEADING}`}>Choose Payment Method</h3>

      {ONLINE_METHODS.map(({ title, subtitle, Icon }) => (
        <div key={title} className={`flex items-center gap-3 ${CARD} !py-3`}>
          <span className={`${ICON_TILE} bg-[#ECFDF5]`}>
            <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-[#111827]">{title}</p>
            <p className={`mt-0.5 ${META}`}>{subtitle}</p>
          </div>
          <span className={`${BADGE} bg-[#F3F4F6] text-[#4B5563]`}>Coming soon</span>
        </div>
      ))}

      <div className="overflow-hidden rounded-[14px] border border-[#16A34A] bg-white ring-1 ring-[#16A34A]">
        <div className="flex items-center gap-3 px-4 py-3">
          <span className={`${ICON_TILE} bg-[#ECFDF5]`}>
            <Banknote className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className={`${CARD_TITLE} !text-[13px] !font-semibold`}>
              {pickup ? 'Cash at the Shop' : 'Cash on Delivery'}
            </p>
            <p className={`mt-0.5 ${META}`}>
              {pickup ? 'Pay when you collect your order' : 'Pay cash at your doorstep'}
            </p>
          </div>
          <span className={`${BADGE} bg-[#ECFDF5] text-[#15803D]`}>Selected</span>
        </div>
        {total < CHANGE_NOTE && (
          <div
            role="radiogroup"
            aria-label="Cash"
            className="grid grid-cols-2 gap-2 border-t border-[#F3F4F6] bg-[#FAFAF9] p-4"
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
    </CheckoutLayout>
  );
}
