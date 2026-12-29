import { useState } from 'react';
import { ArrowRight, Minus, Plus, Store, Tag, Trash2, Truck } from 'lucide-react';

import { Bill, Coupon, FREE_DELIVERY_THRESHOLD } from '@/lib/orders';

import { bulkOffers, lineSaving } from '../../data/bulkPrice';
import { formatRupees } from '../../data/mockStoreData';
import { Product, Shop, WeightVariant } from '../../types/store';
import { ProductVisual } from '../ProductVisual';
import { BillLines } from './BillLines';
import { CARD, CARD_TITLE, ERROR, INPUT, META, OUTLINE, PRIMARY, SCROLL_BAR } from './styles';

export interface BagItem {
  product: Product;
  variant: WeightVariant;
  shop: Shop;
  quantity: number;
  linePrice: number;
}

interface BagStepProps {
  items: BagItem[];
  shops: { name: string; subtotal: number }[];
  suggestions: { product: Product; variant: WeightVariant }[];
  bill: Bill;
  coupons: Coupon[];
  coupon: Coupon | null;
  /** Set when the chosen coupon does not work for this cart. */
  couponProblem: string;
  onUpdateQuantity: (productId: string, variantId: string, delta: number) => void;
  onRemoveItem: (productId: string, variantId: string) => void;
  onAddItem: (productId: string, variantId: string) => void;
  onCouponChange: (coupon: Coupon | null) => void;
  onContinue: () => void;
}

export function BagStep({
  items,
  shops,
  suggestions,
  bill,
  coupons,
  coupon,
  couponProblem,
  onUpdateQuantity,
  onRemoveItem,
  onAddItem,
  onCouponChange,
  onContinue,
}: BagStepProps) {
  const [codeInput, setCodeInput] = useState('');
  const [codeProblem, setCodeProblem] = useState('');

  const shopBelowFree = shops.find((shop) => shop.subtotal < FREE_DELIVERY_THRESHOLD);
  const free = bill.delivery === 0 || !shopBelowFree;
  const progress = free ? 100 : (shopBelowFree.subtotal / FREE_DELIVERY_THRESHOLD) * 100;

  function applyCode() {
    const code = codeInput.trim().toUpperCase();
    if (!code) return setCodeProblem('Enter a coupon code.');
    const found = coupons.find((c) => c.code === code);
    if (!found) return setCodeProblem('This code is not valid.');
    setCodeProblem('');
    onCouponChange(found);
  }

  return (
    <>
      <div
        className={`min-h-0 flex-1 space-y-4 overflow-y-auto bg-white p-4 pb-6 sm:px-5 ${SCROLL_BAR}`}
      >
        <div className="rounded-[14px] border border-[#BBF7D0] bg-[#F0FDF4] p-3">
          <p className="flex items-center gap-1.5 text-xs font-bold text-[#14532D]">
            <Truck className="h-4 w-4 shrink-0 text-[#15803D]" aria-hidden="true" />
            {free
              ? 'FREE doorstep delivery unlocked!'
              : `Add ${formatRupees(FREE_DELIVERY_THRESHOLD - shopBelowFree.subtotal)} more ${
                  shops.length > 1 ? `from ${shopBelowFree.name} ` : ''
                }for FREE delivery`}
          </p>
          <div className="mt-2 h-[7px] overflow-hidden rounded bg-[#DCFCE7]">
            <div
              className="h-full rounded bg-[#15803D] transition-[width] duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        <ul className="!mt-0 divide-y divide-[#F3F4F6]">
          {items.map(({ product, variant, shop, quantity, linePrice }) => (
            <li key={variant.id} className="flex gap-3.5 py-4">
              <div className="h-[68px] w-[68px] shrink-0 overflow-hidden rounded-xl border border-[#E5E7EB]">
                <ProductVisual product={product} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-[#111827]">{product.name}</h3>
                    <p className={`mt-0.5 truncate ${META}`}>{variant.label}</p>
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-[#15803D]">
                      <Store className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{shop.name}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveItem(product.id, variant.id)}
                    aria-label={`Remove ${product.name}`}
                    className="-m-1 rounded-lg p-2 text-[#9CA3AF] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <div className="flex h-[30px] items-center overflow-hidden rounded-lg border border-[#16A34A] bg-[#F0FDF4]">
                    <button
                      type="button"
                      onClick={() => onUpdateQuantity(product.id, variant.id, -1)}
                      aria-label={`Decrease quantity of ${product.name}`}
                      className="flex h-full w-[30px] items-center justify-center text-[#15803D] hover:bg-[#DCFCE7]"
                    >
                      <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <span className="w-7 text-center text-[13px] font-semibold tabular-nums text-[#14532D]">
                      {quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => onUpdateQuantity(product.id, variant.id, 1)}
                      disabled={quantity >= variant.stock}
                      aria-label={`Increase quantity of ${product.name}`}
                      className="flex h-full w-[30px] items-center justify-center bg-[#15803D] text-white hover:bg-[#166534] disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="text-sm font-bold text-[#111827]">{formatRupees(linePrice)}</p>
                    <p className="text-[11px] text-[#6B7280]">
                      {lineSaving(variant, quantity) > 0 && (
                        <s aria-label="Usual price">{formatRupees(variant.price)}</s>
                      )}{' '}
                      {formatRupees(Math.round((linePrice / quantity) * 100) / 100)} each
                    </p>
                  </div>
                </div>
                <BulkHint variant={variant} quantity={quantity} />
              </div>
            </li>
          ))}
        </ul>

        {suggestions.length > 0 && (
          <section className={`${CARD} !bg-[#FAFAF9] !p-3.5`}>
            <h3 className="font-sans text-xs font-semibold text-[#111827]">
              Quick add{shops.length === 1 ? ` from ${shops[0].name}` : ''}
            </h3>
            <ul className="no-scrollbar mt-2.5 flex gap-2.5 overflow-x-auto">
              {suggestions.map(({ product, variant }) => (
                <li
                  key={product.id}
                  className="w-[132px] shrink-0 rounded-xl border border-[#E5E7EB] bg-white p-2"
                >
                  <div className="h-[86px] overflow-hidden rounded-lg [&_span]:hidden">
                    <ProductVisual product={product} />
                  </div>
                  <p className="mt-2 truncate text-xs font-semibold text-[#111827]">
                    {product.name}
                  </p>
                  <p className="truncate text-[11px] text-[#6B7280]">{variant.label}</p>
                  <div className="mt-2 flex items-center justify-between gap-1">
                    <span className="text-xs font-bold tabular-nums text-[#111827]">
                      {formatRupees(variant.price)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onAddItem(product.id, variant.id)}
                      aria-label={`Add ${product.name}`}
                      className="rounded-md border border-[#16A34A] bg-[#F0FDF4] px-2 py-1 text-[11px] font-bold text-[#15803D] hover:bg-[#DCFCE7]"
                    >
                      + Add
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {coupons.length > 0 && (
          <section className={CARD}>
            <h3 className={`flex items-center gap-2 ${CARD_TITLE}`}>
              <Tag className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
              Coupons &amp; Offers
            </h3>
            {coupon ? (
              <>
                <div className="mt-2 flex items-center justify-between rounded-[10px] border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-2.5 text-xs font-bold text-[#14532D]">
                  {coupon.code} {couponProblem ? 'chosen' : 'applied'}
                  <button
                    type="button"
                    onClick={() => {
                      onCouponChange(null);
                      setCodeInput('');
                    }}
                    className="text-[#DC2626] hover:underline"
                  >
                    Remove
                  </button>
                </div>
                {couponProblem && (
                  <p role="alert" className={`mt-1.5 ${ERROR}`}>
                    {couponProblem}
                  </p>
                )}
              </>
            ) : (
              <>
                <form
                  className="mt-2.5 flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    applyCode();
                  }}
                >
                  <input
                    type="text"
                    aria-label="Coupon code"
                    autoCapitalize="characters"
                    autoComplete="off"
                    value={codeInput}
                    onChange={(e) => {
                      setCodeInput(e.target.value);
                      setCodeProblem('');
                    }}
                    placeholder="Enter code"
                    className={`${INPUT} uppercase placeholder:normal-case`}
                  />
                  <button type="submit" className={OUTLINE}>
                    Apply
                  </button>
                </form>
                {codeProblem && (
                  <p role="alert" className={`mt-1.5 ${ERROR}`}>
                    {codeProblem}
                  </p>
                )}
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {coupons.map((c) => (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => {
                        setCodeProblem('');
                        onCouponChange(c);
                      }}
                      className="rounded-lg border border-dashed border-[#86EFAC] bg-[#F0FDF4] px-2.5 py-1.5 text-[11px] font-semibold text-[#14532D] hover:bg-[#DCFCE7]"
                    >
                      {c.code} · {c.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </section>
        )}

        <section className={CARD}>
          <h3 className={`mb-3 ${CARD_TITLE}`}>Bill Details</h3>
          <BillLines {...bill} tip={0} couponCode={coupon?.code ?? null} shopCount={shops.length} />
          <p className="mt-3 flex items-center justify-between border-t border-[#E5E7EB] pt-3 text-[15px] font-bold text-[#111827]">
            To Pay
            <span className="text-lg tabular-nums">{formatRupees(bill.total)}</span>
          </p>
        </section>
      </div>

      <div className="border-t border-[#E5E7EB] bg-white px-4 py-3.5 sm:px-5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#4B5563]">Next: Address, Time Slot &amp; Payment</span>
          {bill.discount > 0 && (
            <span className="font-bold text-[#15803D]">Save {formatRupees(bill.discount)}</span>
          )}
        </div>
        <button type="button" onClick={onContinue} className={`mt-2.5 ${PRIMARY}`}>
          Continue to Checkout • {formatRupees(bill.total)}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </>
  );
}

/** What the bulk price saves, or how many more are needed for the next one. */
function BulkHint({ variant, quantity }: { variant: WeightVariant; quantity: number }) {
  const saving = lineSaving(variant, quantity);
  const next = bulkOffers(variant).find(({ lots }) => lots > quantity && lots <= variant.stock);
  if (saving <= 0 && !next) return null;
  return (
    <p className="mt-2 rounded-lg bg-[#F0FDF4] px-2.5 py-1.5 text-[11px] font-medium tabular-nums text-[#15803D]">
      {saving > 0 && `Bulk price: you save ${formatRupees(saving)}. `}
      {next && `Add ${next.lots - quantity} more to pay ${formatRupees(next.price)} each.`}
    </p>
  );
}
