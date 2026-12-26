import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

import { customerStatus, Order, orderCharges, OrderStatus, slotText } from '@/lib/orders';

import { formatRupees } from '../../data/mockStoreData';
import { CARD, CARD_TITLE, META, OUTLINE, PRIMARY, SCROLL } from './styles';

interface ConfirmedStepProps {
  /** How many orders were placed, one per shop. */
  count: number;
  /** Those orders, once they have loaded. They update by themselves. */
  orders: Order[];
  onContinue: () => void;
  onViewOrders: () => void;
}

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
  return (
    <div className={SCROLL}>
      {orders.length === 0 && (
        <div role="status" className="rounded-[18px] bg-[#14532D] p-[18px] text-white">
          <p className="font-display text-[22px] font-bold">
            {count === 1 ? 'Your order is placed' : `${count} orders are placed`}
          </p>
          <p className="mt-1 text-[13px] text-[#DCFCE7]">Loading the details…</p>
        </div>
      )}
      {orders.length > 1 && (
        <p className={META}>
          Each shop packs and delivers its own order, so you have {count} orders.
        </p>
      )}
      {orders.map((order) => (
        <PlacedOrder key={order.id} order={order} />
      ))}
      <button type="button" onClick={onContinue} className={PRIMARY}>
        Continue Shopping
      </button>
      <button type="button" onClick={onViewOrders} className={`w-full ${OUTLINE}`}>
        View My Orders
      </button>
    </div>
  );
}

function PlacedOrder({ order }: { order: Order }) {
  const [copied, setCopied] = useState(false);
  const shop = order.business_profiles?.business_name ?? 'The shop';
  const pickup = order.fulfillment_type === 'pickup';
  const stagesDone = STAGES_DONE[order.status];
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
    <article className="space-y-3">
      <div className="rounded-[18px] bg-[#14532D] p-[18px]">
        <p className="w-fit rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-bold text-[#DCFCE7]">
          Order #{order.order_number}
        </p>
        <h3
          role="status"
          className="mt-2.5 font-display text-[22px] font-bold leading-tight text-white"
        >
          {HERO_TITLES[order.status]}
        </h3>
        <p className="mt-1 text-[13px] text-[#DCFCE7]">
          {stagesDone === undefined
            ? customerStatus(order).detail
            : `${shop} · ${slotText(order) ?? 'Collect from shop'}`}
        </p>
        {!pickup && order.delivery_otp && stagesDone !== undefined && stagesDone < 4 && (
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 rounded-xl bg-white p-3">
            <div>
              <p className="text-xs font-bold text-[#15803D]">Delivery Verification OTP</p>
              <p className={`mt-0.5 ${META}`}>Share at doorstep drop-off</p>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="sr-only">{order.delivery_otp}</span>
              {[...order.delivery_otp].map((digit, index) => (
                <span
                  key={index}
                  aria-hidden="true"
                  className="flex h-9 w-8 items-center justify-center rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] text-base font-bold tabular-nums text-[#14532D]"
                >
                  {digit}
                </span>
              ))}
              <button
                type="button"
                onClick={() => void copyCode(order.delivery_otp!)}
                aria-label={copied ? 'Copied' : 'Copy OTP'}
                className="flex h-9 w-8 items-center justify-center rounded-lg border border-[#E5E7EB] text-[#15803D] hover:bg-[#F0FDF4]"
              >
                {copied ? (
                  <Check className="h-[15px] w-[15px]" aria-hidden="true" />
                ) : (
                  <Copy className="h-[15px] w-[15px]" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        )}
      </div>

      {stagesDone !== undefined && (
        <section className={CARD}>
          <h4 className={CARD_TITLE}>{pickup ? 'Live Order Status' : 'Live Delivery Status'}</h4>
          <ol className="mt-3.5 space-y-3.5">
            {stages.map((stage, index) => {
              const done = index < stagesDone;
              const current = index === stagesDone;
              return (
                <li
                  key={stage.title}
                  aria-current={current ? 'step' : undefined}
                  className="flex items-center gap-2.5"
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                      done
                        ? 'bg-[#15803D] text-white'
                        : current
                          ? 'border-2 border-[#15803D] bg-[#ECFDF5] text-[#15803D]'
                          : 'border border-[#D1D5DB] text-[#6B7280]'
                    }`}
                  >
                    {done ? <Check className="h-3 w-3" aria-label="Done" /> : index + 1}
                  </span>
                  <span>
                    <span
                      className={`block text-[13px] font-bold ${done || current ? 'text-[#111827]' : 'text-[#6B7280]'}`}
                    >
                      {stage.title}
                      {current && (order.status === 'pending' ? '  • Waiting' : '  • Now')}
                    </span>
                    <span className={META}>{stage.subtitle}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <section className={CARD}>
        <h4 className={CARD_TITLE}>Order Receipt</h4>
        <ul className="mt-2 space-y-2 text-[13px] text-[#4B5563]">
          {order.order_items.map((item) => (
            <li key={item.id} className="flex justify-between gap-2">
              <span>
                {item.quantity} × {item.product_name}
                {item.variant_label && ` (${item.variant_label})`}
              </span>
              <span className="font-semibold tabular-nums text-[#111827]">
                {formatRupees(item.total_price)}
              </span>
            </li>
          ))}
          {orderCharges(order).map((charge) => (
            <li key={charge.label} className="flex justify-between gap-2">
              <span>{charge.label}</span>
              <span className="font-semibold tabular-nums text-[#111827]">
                {formatRupees(charge.amount)}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 flex items-center justify-between border-t border-[#E5E7EB] pt-2.5 text-[15px] font-bold text-[#111827]">
          {order.status === 'delivered'
            ? 'Total Paid'
            : pickup
              ? 'Payable at the Shop'
              : 'Payable on Delivery'}
          <span className="text-lg tabular-nums text-[#15803D]">
            {formatRupees(order.total_amount)}
          </span>
        </p>
        <p className={`mt-2 ${META}`}>Payment: Cash</p>
        {order.delivery_address && (
          <p className={`mt-0.5 break-words ${META}`}>Deliver to: {order.delivery_address}</p>
        )}
      </section>
    </article>
  );
}
