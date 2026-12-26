import { useRef, useState } from 'react';
import { Banknote, Bike, Store } from 'lucide-react';

import { errorCode, errorMessage } from '@/inventory/api';
import { normalisePhone } from '@/inventory/utils/format';
import { deliveryCharge, Fulfillment, Order, OrderRequest, placeOrder } from '@/lib/orders';

import { Account } from '../data/account';
import { formatRupees } from '../data/mockStoreData';
import { FIELD_CLASS, LABEL_CLASS, PRIMARY_BUTTON_CLASS } from './formStyles';

interface CheckoutFormProps {
  account: Account;
  /** Fills in the details used last time. */
  lastOrder: Order | undefined;
  items: { variantId: string; quantity: number }[];
  /** What each shop's items cost. */
  shopSubtotals: number[];
  onOrdered: (orderIds: string[]) => void;
  /** The cart no longer matches the shop's stock or prices. */
  onCartOutdated: () => void;
}

const FULFILLMENTS = [
  { id: 'delivery', label: 'Home delivery', Icon: Bike },
  { id: 'pickup', label: 'Collect from shop', Icon: Store },
] as const;

const MIN_ADDRESS_LENGTH = 10;

function createRequestId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

export function CheckoutForm({
  account,
  lastOrder,
  items,
  shopSubtotals,
  onOrdered,
  onCartOutdated,
}: CheckoutFormProps) {
  const [fulfillment, setFulfillment] = useState<Fulfillment>('delivery');
  const [name, setName] = useState(lastOrder?.customer_name || account.name);
  const [phone, setPhone] = useState(lastOrder?.customer_phone || account.phone);
  const [address, setAddress] = useState(lastOrder?.delivery_address || account.address);
  const [notes, setNotes] = useState('');
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const savingRef = useRef(false);
  // Trying the same order again keeps its id, so a lost reply cannot order twice.
  const lastRequest = useRef({ content: '', id: '' });

  const subtotal = shopSubtotals.reduce((sum, value) => sum + value, 0);
  const delivery = shopSubtotals.reduce(
    (sum, value) => sum + deliveryCharge(value, fulfillment),
    0
  );
  const total = Math.round((subtotal + delivery) * 100) / 100;

  async function handleSubmit() {
    if (savingRef.current) return;
    const digits = normalisePhone(phone);
    if (!name.trim()) return setProblem('Enter your name.');
    if (!digits) return setProblem('Enter a 10-digit phone number.');
    if (fulfillment === 'delivery' && address.trim().length < MIN_ADDRESS_LENGTH) {
      return setProblem('Enter your full delivery address.');
    }
    const request: OrderRequest = {
      items,
      fulfillment,
      name: name.trim(),
      phone: digits,
      address: fulfillment === 'delivery' ? address.trim() : '',
      notes: notes.trim(),
      expectedTotal: total,
    };
    const content = JSON.stringify(request);
    if (lastRequest.current.content !== content) {
      lastRequest.current = { content, id: createRequestId() };
    }
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    try {
      onOrdered(await placeOrder(request, lastRequest.current.id));
    } catch (error) {
      setProblem(errorMessage(error));
      const code = errorCode(error);
      if (
        code === 'INSUFFICIENT_STOCK' ||
        code === 'ITEM_UNAVAILABLE' ||
        code === 'PRICE_CHANGED'
      ) {
        onCartOutdated();
      }
    }
    savingRef.current = false;
    setSaving(false);
  }

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onChange={() => setProblem('')}
      onSubmit={(e) => {
        e.preventDefault();
        void handleSubmit();
      }}
    >
      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
        <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="How to get it">
          {FULFILLMENTS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={fulfillment === id}
              onClick={() => {
                setFulfillment(id);
                setProblem('');
              }}
              className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border px-2 text-sm font-semibold transition-colors ${
                fulfillment === id
                  ? 'border-[#16A34A] bg-[#F0FDF4] text-[#15803D]'
                  : 'border-[#D1D5DB] bg-white text-[#4B5563] hover:bg-[#FAFAF9]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>

        <label className={LABEL_CLASS}>
          Your name
          <input
            type="text"
            autoComplete="name"
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={FIELD_CLASS}
          />
        </label>
        <label className={LABEL_CLASS}>
          Phone number
          <input
            type="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className={FIELD_CLASS}
          />
        </label>
        {fulfillment === 'delivery' && (
          <label className={LABEL_CLASS}>
            Delivery address
            <textarea
              rows={3}
              autoComplete="street-address"
              maxLength={500}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="House, street, area, PIN code"
              className={FIELD_CLASS}
            />
          </label>
        )}
        <label className={LABEL_CLASS}>
          Note for the shop (optional)
          <input
            type="text"
            maxLength={500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className={FIELD_CLASS}
          />
        </label>

        <dl className="space-y-2 rounded-2xl border border-[#E5E7EB] bg-[#FAFAF9] p-4 text-sm text-[#4B5563]">
          <div className="flex justify-between">
            <dt>Items</dt>
            <dd className="tabular-nums text-[#111827]">{formatRupees(subtotal)}</dd>
          </div>
          {fulfillment === 'delivery' && (
            <div className="flex justify-between">
              <dt>Delivery</dt>
              <dd className="tabular-nums text-[#111827]">
                {delivery === 0 ? 'Free' : formatRupees(delivery)}
              </dd>
            </div>
          )}
          <div className="flex justify-between border-t border-[#E5E7EB] pt-2.5 text-base font-bold text-[#111827]">
            <dt>To pay</dt>
            <dd className="tabular-nums">{formatRupees(total)}</dd>
          </div>
        </dl>
        <p className="flex items-center gap-2 text-sm text-[#4B5563]">
          <Banknote className="h-4 w-4 shrink-0 text-[#15803D]" aria-hidden="true" />
          {fulfillment === 'delivery'
            ? 'Pay in cash when your order arrives.'
            : 'Pay in cash when you collect it.'}
        </p>
      </div>

      <div className="border-t border-[#E5E7EB] bg-white px-5 py-4">
        {problem && (
          <p role="alert" className="mb-3 text-sm font-medium text-[#B91C1C]">
            {problem}
          </p>
        )}
        <button
          type="submit"
          disabled={saving || items.length === 0}
          className={PRIMARY_BUTTON_CLASS}
        >
          {saving ? 'Placing your order…' : `Place Order • ${formatRupees(total)}`}
        </button>
      </div>
    </form>
  );
}
