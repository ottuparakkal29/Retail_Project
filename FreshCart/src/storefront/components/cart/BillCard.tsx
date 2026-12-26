import { Bill } from '@/lib/orders';

import { formatRupees } from '../../data/mockStoreData';
import { CARD, CARD_TITLE } from './styles';

interface BillCardProps {
  bill: Bill;
  tip: number;
  couponCode: string | null;
  shopCount: number;
}

export function BillCard({ bill, tip, couponCode, shopCount }: BillCardProps) {
  const perShop = shopCount > 1 ? ` (${shopCount} shops)` : '';
  return (
    <section className={CARD}>
      <h3 className={CARD_TITLE}>Bill Details</h3>
      <dl className="mt-2 space-y-2 text-[13px] text-[#4B5563] [&_dd]:font-semibold [&_dd]:tabular-nums [&_dd]:text-[#111827] [&_div]:flex [&_div]:items-center [&_div]:justify-between">
        <div>
          <dt>Item Total</dt>
          <dd>{formatRupees(bill.subtotal)}</dd>
        </div>
        {bill.discount > 0 && (
          <div className="font-bold text-[#15803D]">
            <dt>Coupon ({couponCode})</dt>
            <dd className="!font-bold !text-[#15803D]">-{formatRupees(bill.discount)}</dd>
          </div>
        )}
        <div>
          <dt>Delivery Fee{perShop}</dt>
          <dd className={bill.delivery === 0 ? '!font-bold !text-[#15803D]' : ''}>
            {bill.delivery === 0 ? 'FREE' : formatRupees(bill.delivery)}
          </dd>
        </div>
        <div>
          <dt>Handling / Platform Fee{perShop}</dt>
          <dd>{formatRupees(bill.handling)}</dd>
        </div>
        {tip > 0 && (
          <div>
            <dt>Rider Tip</dt>
            <dd>{formatRupees(tip)}</dd>
          </div>
        )}
        <div className="mt-1 border-t border-[#E5E7EB] pt-2.5 text-[15px] font-bold text-[#111827]">
          <dt>To Pay</dt>
          <dd className="text-lg !font-bold">{formatRupees(bill.total + tip)}</dd>
        </div>
      </dl>
    </section>
  );
}
