import React, { useState } from 'react';
import { LocateFixed } from 'lucide-react';

import { DeliveryPerson, TeamOrder } from '@/lib/delivery';

import { formatRupees } from '../../utils/format';
import { CARD, count } from './styles';

/** The choice for an order that the shop brings itself. */
const SHOP = 'shop';

interface AssignmentsProps {
  orders: TeamOrder[];
  people: DeliveryPerson[];
  trackedId?: string;
  onTrack: (orderId: string) => void;
  /** Resolves to true when saved. */
  onAssign: (orderId: string, staffId: string | null) => Promise<boolean>;
}

const COLUMNS =
  'xl:grid xl:grid-cols-[1.1fr_1.8fr_0.8fr_1.1fr_1.1fr_1.7fr_7rem] xl:items-center xl:gap-3';

export const Assignments: React.FC<AssignmentsProps> = ({ orders, ...rest }) => {
  const open = orders.filter((order) => order.status !== 'delivered');
  const products = open.reduce((sum, order) => sum + order.products, 0);
  return (
    <section aria-labelledby="assignments-title" className={CARD}>
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-slate-200 p-4 sm:px-5">
        <div>
          <h2 id="assignments-title" className="text-lg font-bold text-slate-900">
            Order Assignments
          </h2>
          <p className="text-[13px] text-slate-600">
            Packed orders, orders on the road and today’s deliveries. Only online partners are
            shown.
          </p>
        </div>
        <p className="font-mono text-xs font-semibold text-slate-600">
          {count(open.length, 'open order')} · {count(products, 'product')}
        </p>
      </div>
      {orders.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-slate-600">
          Nothing to assign now. An order appears here when you start packing it.
        </p>
      ) : (
        <>
          <div
            aria-hidden="true"
            className={`hidden border-b border-slate-200 bg-slate-50 px-5 py-2.5 text-xs font-semibold text-slate-600 ${COLUMNS}`}
          >
            {['Order', 'Customer', 'Products', 'Status', 'Payment', 'Deliveryman', 'Map'].map(
              (name) => (
                <span key={name} className="last:text-right">
                  {name}
                </span>
              )
            )}
          </div>
          <ul aria-label="Order assignments" className="divide-y divide-slate-100">
            {orders.map((order) => (
              <Row key={order.id} order={order} {...rest} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
};

const Row: React.FC<Omit<AssignmentsProps, 'orders'> & { order: TeamOrder }> = ({
  order,
  people,
  trackedId,
  onTrack,
  onAssign,
}) => {
  // Empty for a packed order, which nobody has yet.
  const current = order.status === 'preparing' ? '' : (order.staff_id ?? SHOP);
  const [chosen, setChosen] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const value = chosen ?? current;
  const person = people.find(({ id }) => id === order.staff_id);
  const choices = people.filter((each) => each.joined && (each.online || each.id === current));
  const delivered = order.status === 'delivered';

  const status = delivered
    ? { text: 'Delivered', color: 'text-[#15803D]' }
    : order.status === 'preparing'
      ? { text: 'Packed at shop', color: 'text-slate-700' }
      : order.staff_id && !order.picked_up_at
        ? { text: 'Ready for Pickup', color: 'text-amber-700' }
        : { text: 'Out for Delivery', color: 'text-[#15803D]' };

  const save = async () => {
    setSaving(true);
    await onAssign(order.id, value === SHOP ? null : value);
    setChosen(null);
    setSaving(false);
  };

  return (
    <li className={`px-4 py-4 text-sm sm:px-5 xl:py-3 ${COLUMNS}`}>
      <div className="flex items-center justify-between gap-3 xl:contents">
        <span className="break-words font-mono text-[13px] font-semibold text-slate-900">
          {order.order_number}
        </span>
        <span className={`font-semibold xl:order-3 ${status.color}`}>{status.text}</span>
        <div className="hidden min-w-0 xl:order-1 xl:block">
          <Customer order={order} />
        </div>
      </div>
      <div className="mt-2 xl:hidden">
        <Customer order={order} />
      </div>
      <div className="mt-2 flex justify-between gap-3 xl:order-2 xl:mt-0 xl:contents">
        <span className="text-slate-700 xl:order-2">{count(order.products, 'item')}</span>
        <span className="font-mono text-[13px] text-slate-700 xl:order-4">
          {order.payment_method === 'cod' ? 'COD' : 'Paid'} · {formatRupees(order.total)}
        </span>
      </div>
      <div className="mt-3 flex items-center gap-2.5 xl:order-5 xl:mt-0 xl:contents">
        {delivered ? (
          <span className="min-w-0 grow break-words text-slate-600 xl:order-5">
            {person?.name ?? (order.staff_id ? 'Former partner' : 'Your shop')}
          </span>
        ) : (
          <select
            aria-label={`Deliveryman for ${order.order_number}`}
            value={value}
            disabled={saving}
            onChange={(e) => setChosen(e.target.value)}
            className="h-10 min-w-0 grow rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] text-slate-900 focus:border-[#15803D] focus:outline-none focus:ring-4 focus:ring-[#16A34A]/15 xl:order-5"
          >
            {current === '' && <option value="">Choose…</option>}
            {choices.map(({ id, name, online }) => (
              <option key={id} value={id}>
                {name} ({online ? 'Online' : 'Offline'})
              </option>
            ))}
            {current !== '' && current !== SHOP && !person && (
              <option value={current}>Former partner</option>
            )}
            <option value={SHOP}>My shop delivers it</option>
          </select>
        )}
        <span className="shrink-0 xl:order-6 xl:text-right">
          {value !== current ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void save()}
              className="h-10 rounded-lg bg-[#15803D] px-3.5 text-[13px] font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
            >
              {saving ? 'Saving…' : current === '' ? 'Send now' : 'Change'}
            </button>
          ) : order.status === 'out_for_delivery' && order.staff_id ? (
            <button
              type="button"
              aria-pressed={order.id === trackedId}
              onClick={() => onTrack(order.id)}
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-semibold transition-colors ${
                order.id === trackedId
                  ? 'border-[#86EFAC] bg-[#F0FDF4] text-[#14532D]'
                  : 'border-slate-200 text-slate-800 hover:bg-slate-50'
              }`}
            >
              <LocateFixed className="h-4 w-4 text-[#15803D]" />
              {order.id === trackedId ? 'Tracking' : 'Track'}
            </button>
          ) : null}
        </span>
      </div>
    </li>
  );
};

const Customer: React.FC<{ order: TeamOrder }> = ({ order }) => (
  <>
    <p className="break-words font-semibold text-slate-900">{order.customer_name ?? 'Customer'}</p>
    <p className="line-clamp-2 break-words text-xs text-slate-600">{order.address}</p>
  </>
);
