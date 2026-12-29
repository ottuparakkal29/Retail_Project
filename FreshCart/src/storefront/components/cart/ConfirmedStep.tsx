import { ReactNode, useState } from 'react';
import { Check, CircleCheck, Copy, Package } from 'lucide-react';

import { bulkSaving, customerStatus, Order, OrderStatus, slotText } from '@/lib/orders';

import { formatRupees } from '../../data/mockStoreData';
import { BillLines } from './BillLines';
import { CARD, HEADING, META, OUTLINE, PRIMARY, SCROLL_BAR } from './styles';

interface ConfirmedStepProps {
  /** How many orders were placed, one per shop. */
  count: number;
  /** Those orders, once they have loaded. They update by themselves. */
  orders: Order[];
  onContinue: () => void;
  onViewOrders: () => void;
}

const HERO =
  'rounded-2xl bg-gradient-to-br from-[#14532D] via-[#15803D] to-[#166534] p-5 text-white sm:p-[22px]';
const HERO_TITLE = 'font-display text-[24px] font-bold leading-tight sm:text-[28px]';

const HERO_TITLES: Record<OrderStatus, string> = {
  pending: 'Waiting for the shop to accept',
  accepted: 'The shop accepted your order!',
  preparing: 'Your basket is being packed',
  ready_for_pickup: 'Ready to collect!',
  out_for_delivery: 'Fresh groceries on the way!',
  delivered: 'Enjoy your groceries!',
  rejected: 'The shop could not take this order',
  cancelled: 'You cancelled this order',
};

/** The number of finished stages for each status. */
const STAGES_DONE: Partial<Record<OrderStatus, number>> = {
  pending: 0,
  accepted: 1,
  preparing: 1,
  ready_for_pickup: 2,
  out_for_delivery: 2,
  delivered: 4,
};

export function ConfirmedStep({ count, orders, onContinue, onViewOrders }: ConfirmedStepProps) {
  const actions = (
    <div className="space-y-3.5">
      <button type="button" onClick={onContinue} className={PRIMARY}>
        Continue Shopping
      </button>
      <button type="button" onClick={onViewOrders} className={`w-full ${OUTLINE}`}>
        View My Orders
      </button>
    </div>
  );

  return (
    <div
      className={`min-h-0 flex-1 space-y-5 overflow-y-auto p-4 min-[900px]:p-[26px] ${SCROLL_BAR}`}
    >
      {orders.length === 0 && (
        <>
          <div role="status" className={HERO}>
            <p className={HERO_TITLE}>
              {count === 1 ? 'Your order is placed' : `${count} orders are placed`}
            </p>
            <p className="mt-1.5 text-[13px] text-[#DCFCE7]">Loading the details…</p>
          </div>
          {actions}
        </>
      )}
      {orders.length > 1 && (
        <p className={META}>
          Each shop packs and delivers its own order, so you have {count} orders.
        </p>
      )}
      {orders.map((order, index) => (
        <PlacedOrder key={order.id} order={order}>
          {index === orders.length - 1 && actions}
        </PlacedOrder>
      ))}
    </div>
  );
}

function PlacedOrder({ order, children }: { order: Order; children: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const shop = order.business_profiles?.business_name ?? 'The shop';
  const pickup = order.fulfillment_type === 'pickup';
  const stagesDone = STAGES_DONE[order.status];
  const placedAt = new Date(order.created_at).toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
  });
  const stages = [
    {
      title: 'Order Confirmed',
      subtitle:
        order.status === 'pending' ? `Waiting for ${shop} to accept` : `Accepted by ${shop}`,
    },
    { title: 'Hand-Packing Basket', subtitle: 'Checking freshness & pack weights' },
    pickup
      ? { title: 'Ready to Collect', subtitle: `Collect it from ${shop}` }
      : { title: 'Out for Delivery', subtitle: 'Your order is on the way' },
    pickup
      ? { title: 'Collected', subtitle: 'Paid at the shop' }
      : { title: 'Delivered', subtitle: 'Verified with your 4-digit code' },
  ];

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Copying can be blocked; the code is on screen.
    }
  }

  return (
    <article className="grid items-start gap-5 min-[900px]:grid-cols-[minmax(0,1.42fr)_minmax(0,1fr)] min-[900px]:gap-6">
      <div className="space-y-5">
        <div className={HERO}>
          <p className="flex w-fit items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
            <CircleCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Order #{order.order_number}
            {order.status === 'pending' && ' Placed'}
            {!!stagesDone && ' Confirmed'}
          </p>
          <h3 role="status" className={`mt-3 ${HERO_TITLE}`}>
            {HERO_TITLES[order.status]}
          </h3>
          <p className="mt-1.5 text-[13px] text-[#DCFCE7]">
            {stagesDone === undefined
              ? customerStatus(order).detail
              : `Placed at ${placedAt} · ${slotText(order) ?? 'Collect from shop'}`}
          </p>
          {!pickup && order.delivery_otp && stagesDone !== undefined && stagesDone < 4 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-4">
              <div className="min-w-[130px] flex-1">
                <p className="text-xs font-semibold text-[#15803D]">Delivery Verification OTP</p>
                <p className={`mt-0.5 ${META}`}>Share this 4-digit code at doorstep drop-off.</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="sr-only">{order.delivery_otp}</span>
                {[...order.delivery_otp].map((digit, index) => (
                  <span
                    key={index}
                    aria-hidden="true"
                    className="flex h-10 w-9 items-center justify-center rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] text-lg font-bold tabular-nums text-[#14532D]"
                  >
                    {digit}
                  </span>
                ))}
                <button
                  type="button"
                  onClick={() => void copyCode(order.delivery_otp!)}
                  className="ml-1 flex h-10 items-center gap-1.5 rounded-lg border border-[#E5E7EB] px-3 text-xs font-semibold text-[#111827] hover:bg-[#F0FDF4]"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          )}
        </div>

        {stagesDone !== undefined && (
          <section className={`${CARD} sm:!p-[18px]`}>
            <h4 className={`font-display ${HEADING}`}>
              {pickup ? 'Live Order Status' : 'Live Delivery Status'}
            </h4>
            <p className={`mt-0.5 ${META}`}>Updates by itself as {shop} works on your order.</p>
            <ol className="mt-4">
              {stages.map((stage, index) => {
                const done = index < stagesDone;
                const current = index === stagesDone;
                return (
                  <li
                    key={stage.title}
                    aria-current={current ? 'step' : undefined}
                    className="flex gap-3.5"
                  >
                    <span className="flex flex-col items-center">
                      <span
                        className={`flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                          done
                            ? 'bg-[#15803D] text-white'
                            : current
                              ? 'border-[1.5px] border-[#15803D] bg-[#ECFDF5] text-[#15803D]'
                              : 'border border-[#E5E7EB] bg-[#FAFAF9] text-[#6B7280]'
                        }`}
                      >
                        {done ? <Check className="h-3.5 w-3.5" aria-label="Done" /> : index + 1}
                      </span>
                      {index < stages.length - 1 && (
                        <span
                          aria-hidden="true"
                          className={`my-1 min-h-[26px] w-0.5 flex-1 ${done ? 'bg-[#15803D]' : 'bg-[#E5E7EB]'}`}
                        />
                      )}
                    </span>
                    <span className="pb-4">
                      <span
                        className={`block text-[13px] font-semibold ${done || current ? 'text-[#111827]' : 'text-[#6B7280]'}`}
                      >
                        {stage.title}
                        {current && (
                          <span className="ml-2 text-xs text-[#15803D]">
                            • {order.status === 'pending' ? 'Waiting' : 'Now'}
                          </span>
                        )}
                      </span>
                      <span className={`mt-0.5 block ${META}`}>{stage.subtitle}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          </section>
        )}
      </div>

      <div className="space-y-4">
        <section className={`${CARD} sm:!p-[18px]`}>
          <h4 className={`flex items-center gap-2 font-display ${HEADING}`}>
            <Package className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
            Order Receipt
          </h4>
          <ul className="mt-2.5 divide-y divide-[#F3F4F6] border-b border-[#E5E7EB] pb-2">
            {order.order_items.map((item) => (
              <li key={item.id} className="flex justify-between gap-3 py-2.5 text-[13px]">
                <span className="min-w-0 break-words text-[#111827]">
                  {item.quantity} × {item.product_name}
                  {item.variant_label && (
                    <span className={`mt-0.5 block ${META}`}>{item.variant_label}</span>
                  )}
                  {item.bulk_note && (
                    <span className={`mt-0.5 block ${META}`}>{item.bulk_note}</span>
                  )}
                  {bulkSaving(item) > 0 && (
                    <span className="mt-0.5 block text-[11px] font-medium text-[#15803D]">
                      Bulk price: you saved {formatRupees(bulkSaving(item))}
                    </span>
                  )}
                </span>
                <span className="font-semibold tabular-nums text-[#111827]">
                  {formatRupees(item.total_price)}
                </span>
              </li>
            ))}
          </ul>
          <div className="border-b border-[#E5E7EB] py-3.5">
            <BillLines
              subtotal={order.subtotal}
              discount={order.discount_amount}
              couponCode={order.coupon_code}
              delivery={pickup ? null : order.delivery_charge}
              handling={order.handling_fee}
              tip={order.tip_amount}
            />
          </div>
          <p className="flex items-center justify-between pt-3 text-sm font-bold text-[#111827]">
            {order.status === 'delivered'
              ? 'Total Paid'
              : pickup
                ? 'Payable at the Shop'
                : 'Payable on Delivery'}
            <span className="text-base tabular-nums text-[#15803D]">
              {formatRupees(order.total_amount)}
            </span>
          </p>
          <div
            className={`mt-3.5 space-y-1.5 break-words rounded-[10px] bg-[#FAFAF9] p-3 ${META} [&_b]:font-semibold [&_b]:text-[#111827]`}
          >
            <p>
              <b>Payment:</b> {pickup ? 'Cash at the shop' : 'Cash on delivery'}
            </p>
            {order.delivery_address && (
              <p>
                <b>Deliver to:</b> {order.delivery_address}
              </p>
            )}
            {order.customer_notes && (
              <p>
                <b>Instructions:</b> {order.customer_notes}
              </p>
            )}
          </div>
        </section>
        {children}
      </div>
    </article>
  );
}
