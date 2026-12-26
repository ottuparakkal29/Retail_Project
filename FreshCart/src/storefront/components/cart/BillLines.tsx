import { formatRupees } from '../../data/mockStoreData';

interface BillLinesProps {
  subtotal: number;
  discount: number;
  couponCode: string | null;
  /** null when the customer collects the order. */
  delivery: number | null;
  handling: number;
  tip: number;
  shopCount?: number;
}

/** Everything that makes up a total, one line each. */
export function BillLines({
  subtotal,
  discount,
  couponCode,
  delivery,
  handling,
  tip,
  shopCount = 1,
}: BillLinesProps) {
  const perShop = shopCount > 1 ? ` (${shopCount} shops)` : '';
  return (
    <dl className="space-y-2.5 text-[13px] text-[#4B5563] [&_dd]:font-medium [&_dd]:tabular-nums [&_dd]:text-[#111827] [&_div]:flex [&_div]:items-center [&_div]:justify-between [&_div]:gap-2">
      <div>
        <dt>Item Total</dt>
        <dd>{formatRupees(subtotal)}</dd>
      </div>
      {discount > 0 && (
        <div className="text-[#15803D]">
          <dt>Coupon Discount ({couponCode})</dt>
          <dd className="!font-bold !text-[#15803D]">-{formatRupees(discount)}</dd>
        </div>
      )}
      {delivery !== null && (
        <div>
          <dt>Delivery Fee{perShop}</dt>
          <dd className={delivery === 0 ? '!font-bold !text-[#15803D]' : ''}>
            {delivery === 0 ? 'FREE' : formatRupees(delivery)}
          </dd>
        </div>
      )}
      {handling > 0 && (
        <div>
          <dt>Handling Fee{perShop}</dt>
          <dd>{formatRupees(handling)}</dd>
        </div>
      )}
      {tip > 0 && (
        <div>
          <dt>Rider Tip</dt>
          <dd>{formatRupees(tip)}</dd>
        </div>
      )}
    </dl>
  );
}
