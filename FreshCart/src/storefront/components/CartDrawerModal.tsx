import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, LoaderCircle, ShoppingBasket, X } from 'lucide-react';

import { errorCode, errorMessage } from '@/inventory/api';
import { normalisePhone } from '@/inventory/utils/format';
import { cartBill, Coupon, loadCoupons, Order, OrderRequest, placeOrder } from '@/lib/orders';

import { Account } from '../data/account';
import {
  formatAddress,
  loadAddresses,
  NewAddress,
  removeAddress,
  saveAddress,
  SavedAddress,
} from '../data/addresses';
import { formatRupees } from '../data/mockStoreData';
import { CartItem, Catalog } from '../types/store';
import { AddressStep, Contact, SlotChoice, SLOTS } from './cart/AddressStep';
import { BagStep } from './cart/BagStep';
import { Summary } from './cart/CheckoutLayout';
import { ConfirmedStep } from './cart/ConfirmedStep';
import { CHANGE_NOTE, PaymentStep } from './cart/PaymentStep';
import { PRIMARY } from './cart/styles';

interface CartDrawerModalProps {
  open: boolean;
  onClose: () => void;
  catalog: Catalog;
  cartItems: CartItem[];
  onUpdateQuantity: (productId: string, variantId: string, delta: number) => void;
  onRemoveItem: (productId: string, variantId: string) => void;
  onAddItem: (productId: string, variantId: string) => void;
  onClearCart: () => void;
  /** null when nobody is signed in. */
  account: Account | null;
  orders: Order[] | null;
  onSignIn: () => void;
  onOrdered: () => void;
  onViewOrders: () => void;
  onCartOutdated: () => void;
}

type Step = 'cart' | 'delivery' | 'payment' | 'processing' | 'success';

const STEPS = ['Bag', 'Address', 'Payment', 'Confirmed'];
const STEP_INDEX: Record<Step, number> = {
  cart: 0,
  delivery: 1,
  payment: 2,
  processing: 2,
  success: 3,
};
const MAX_SUGGESTIONS = 8;
/** The cart, coupon or prices changed since this page loaded them. */
const OUTDATED_CODES = ['INSUFFICIENT_STOCK', 'ITEM_UNAVAILABLE', 'PRICE_CHANGED'];

function createRequestId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

function whyCouponFails(
  coupon: Coupon | null,
  shopSubtotals: number[],
  orders: Order[] | null
): string {
  if (!coupon) return '';
  const used = orders?.some(
    (order) =>
      order.coupon_code === coupon.code &&
      order.status !== 'rejected' &&
      order.status !== 'cancelled'
  );
  if (used) return `You have already used ${coupon.code}.`;
  const missing = coupon.min_subtotal - Math.max(0, ...shopSubtotals);
  if (missing <= 0) return '';
  return `Add ${formatRupees(missing)} more${
    shopSubtotals.length > 1 ? ' from one shop' : ''
  } to use ${coupon.code}.`;
}

export function CartDrawerModal({
  open,
  onClose,
  catalog,
  cartItems,
  onUpdateQuantity,
  onRemoveItem,
  onAddItem,
  onClearCart,
  account,
  orders,
  onSignIn,
  onOrdered,
  onViewOrders,
  onCartOutdated,
}: CartDrawerModalProps) {
  const [chosenStep, setStep] = useState<Step>('cart');
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [coupon, setCoupon] = useState<Coupon | null>(null);
  const [addresses, setAddresses] = useState<SavedAddress[] | null>(null);
  const [addressId, setAddressId] = useState<string | null>(null);
  const [contact, setContact] = useState<Contact>({ name: '', phone: '' });
  const [slot, setSlot] = useState<SlotChoice>('express');
  const [preferences, setPreferences] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [chosenTip, setTip] = useState(0);
  const [needsChange, setNeedsChange] = useState(false);
  const [problem, setProblem] = useState('');
  const [placedIds, setPlacedIds] = useState<string[]>([]);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const placing = useRef(false);
  // Trying the same order again keeps its id, so a lost reply cannot order twice.
  const lastRequest = useRef({ content: '', id: '' });

  const handleClose = useCallback(() => {
    if (placing.current) return;
    setStep('cart');
    setProblem('');
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') handleClose();
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, handleClose]);

  useEffect(() => {
    if (!open) return;
    // Without them the cart works as usual, only without offers.
    loadCoupons().then(setCoupons, () => {});
  }, [open]);

  // Nothing of one customer may stay for the next.
  useEffect(() => {
    setAddresses(null);
    setAddressId(null);
    setPlacedIds([]);
    setPreferences([]);
    setNote('');
    setContact({ name: account?.name ?? '', phone: account?.phone ?? '' });
    if (!account) return;
    let cancelled = false;
    loadAddresses(account.id).then(
      (loaded) => {
        if (cancelled) return;
        setAddresses(loaded);
        setAddressId(loaded[0]?.id ?? null);
      },
      () => {
        // A new address can still be entered.
        if (!cancelled) setAddresses([]);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [account]);

  if (!open) return null;

  const items = cartItems.flatMap((item) => {
    const product = catalog.products.find((p) => p.id === item.productId);
    const variant = product?.variants.find((v) => v.id === item.variantId);
    const shop = catalog.shops.find((s) => s.id === product?.shopId);
    if (!product || !variant || !shop) return [];
    const linePrice = variant.price * item.quantity;
    return [{ product, variant, shop, quantity: item.quantity, linePrice }];
  });
  const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);

  // Each shop is its own order with its own delivery.
  const shopTotals = new Map<string, { name: string; subtotal: number }>();
  for (const { shop, linePrice } of items) {
    const shopTotal = shopTotals.get(shop.id) ?? { name: shop.name, subtotal: 0 };
    shopTotal.subtotal += linePrice;
    shopTotals.set(shop.id, shopTotal);
  }
  const shops = [...shopTotals.values()];
  const shopSubtotals = shops.map((shop) => shop.subtotal);

  const inCart = new Set(items.map((item) => item.product.id));
  const suggestions = catalog.products
    .filter((product) => shopTotals.has(product.shopId) && !inCart.has(product.id))
    .flatMap((product) => {
      const preferred = product.variants[product.defaultVariantIndex];
      const variant =
        preferred?.stock >= 1 ? preferred : product.variants.find((v) => v.stock >= 1);
      return variant ? [{ product, variant }] : [];
    })
    .slice(0, MAX_SUGGESTIONS);

  const couponProblem = whyCouponFails(coupon, shopSubtotals, orders);
  const validCoupon = couponProblem ? null : coupon;
  const pickup = slot === 'pickup';
  // The bag shows the usual delivery fee; collecting is chosen in the next step.
  const bagBill = cartBill(shopSubtotals, 'delivery', validCoupon);
  const bill = cartBill(shopSubtotals, pickup ? 'pickup' : 'delivery', validCoupon);
  const tip = pickup ? 0 : chosenTip;

  const checkingOut = chosenStep === 'delivery' || chosenStep === 'payment';
  const step = checkingOut && (!account || items.length === 0) ? 'cart' : chosenStep;
  const isBag = step === 'cart';

  async function handlePlaceOrder() {
    if (placing.current) return;
    const address = addresses?.find((a) => a.id === addressId);
    if (!pickup && !address) return setStep('delivery');
    const total = bill.total + tip;
    const request: OrderRequest = {
      items: items.map(({ variant, quantity }) => ({ variantId: variant.id, quantity })),
      fulfillment: pickup ? 'pickup' : 'delivery',
      name: pickup ? contact.name.trim() : address!.recipient,
      phone: pickup ? normalisePhone(contact.phone)! : address!.phone,
      address: pickup ? '' : formatAddress(address!),
      notes: [
        ...(pickup ? [] : preferences),
        note.trim(),
        needsChange && total < CHANGE_NOTE ? `Bring change for ${formatRupees(CHANGE_NOTE)}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
      slot: pickup ? null : slot,
      tip,
      couponCode: validCoupon?.code ?? null,
      expectedTotal: Math.round(total * 100) / 100,
    };
    const content = JSON.stringify(request);
    if (lastRequest.current.content !== content) {
      lastRequest.current = { content, id: createRequestId() };
    }
    placing.current = true;
    setProblem('');
    setStep('processing');
    try {
      setPlacedIds(await placeOrder(request, lastRequest.current.id));
      setStep('success');
      setCoupon(null);
      setTip(0);
      setNeedsChange(false);
      setPreferences([]);
      setNote('');
      onOrdered();
    } catch (error) {
      setProblem(errorMessage(error));
      setStep('payment');
      if (OUTDATED_CODES.includes(errorCode(error) ?? '')) onCartOutdated();
    }
    placing.current = false;
  }

  const titles: Record<Step, string> = {
    cart: 'Your FreshCart',
    delivery: 'Delivery Address & Slot',
    payment: 'Secure Payment',
    processing: 'Placing Your Order',
    success: 'Order Placed',
  };
  const placedOrders = (orders ?? []).filter((order) => placedIds.includes(order.id));
  const shopNames =
    step === 'success'
      ? placedOrders.flatMap((order) => order.business_profiles?.business_name ?? [])
      : shops.map((shop) => shop.name);
  const district =
    shopNames.length === 1 && catalog.shops.find((shop) => shop.name === shopNames[0])?.district;
  const subtitle = `${shopNames.join(', ')} · ${district ? `${district} ` : ''}Express Checkout`;

  const summary: Summary = {
    items,
    bill,
    tip,
    couponCode: validCoupon?.code ?? null,
    shopCount: shops.length,
    pickup,
  };
  const address = addresses?.find((a) => a.id === addressId);
  const eta = SLOTS.find((option) => option.id === slot)?.eta;
  const destination = pickup
    ? { label: 'Collect from Shop', detail: shopNames.join(', ') }
    : {
        label: address?.label ?? 'Address',
        detail: address ? `${formatAddress(address)} · ${eta}` : 'Not chosen',
      };

  return (
    <div
      className={`animate-modal-fade fixed inset-0 z-50 flex items-end justify-center bg-[#111827]/50 min-[900px]:backdrop-blur-[3px] ${
        isBag
          ? 'min-[900px]:items-stretch min-[900px]:justify-end'
          : 'min-[900px]:items-center min-[900px]:p-5'
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="cart-drawer-title"
      onClick={handleClose}
    >
      <aside
        className={`animate-sheet-up flex h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-[#FAFAF9] shadow-2xl ${
          isBag
            ? 'min-[900px]:animate-drawer-right min-[900px]:h-full min-[900px]:max-w-[460px] min-[900px]:rounded-none'
            : 'min-[900px]:h-[min(100%,720px)] min-[900px]:max-w-[976px] min-[900px]:rounded-[20px]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex flex-wrap items-center justify-between gap-x-3 border-b border-[#E5E7EB] bg-white px-4 py-3.5 sm:px-5 min-[900px]:flex-nowrap">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            {(step === 'delivery' || step === 'payment') && (
              <button
                type="button"
                onClick={() => {
                  setProblem('');
                  setStep(step === 'payment' ? 'delivery' : 'cart');
                }}
                aria-label="Back"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] border border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F0FDF4]"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <div className="min-w-0">
              <h2
                id="cart-drawer-title"
                className={`truncate font-bold text-[#111827] ${isBag ? 'text-lg' : 'text-base'}`}
              >
                {titles[step]}
              </h2>
              {!isBag && shopNames.length > 0 && (
                <p className="mt-0.5 truncate text-[11px] text-[#6B7280]">{subtitle}</p>
              )}
            </div>
            {isBag && items.length > 0 && (
              <span className="shrink-0 rounded-full bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-semibold text-[#15803D]">
                {totalUnits} {totalUnits === 1 ? 'item' : 'items'}
              </span>
            )}
          </div>
          {!isBag && (
            <ol className="order-last mt-3 flex w-full items-center justify-center min-[900px]:order-none min-[900px]:mt-0 min-[900px]:w-auto">
              {STEPS.map((label, index) => {
                const done = index < STEP_INDEX[step];
                const current = index === STEP_INDEX[step];
                return (
                  <Fragment key={label}>
                    {index > 0 && (
                      <li
                        aria-hidden="true"
                        className={`mx-1.5 h-px w-3 sm:mx-2 sm:w-[22px] ${
                          index <= STEP_INDEX[step] ? 'bg-[#15803D]' : 'bg-[#E5E7EB]'
                        }`}
                      />
                    )}
                    <li
                      aria-current={current ? 'step' : undefined}
                      className={`flex items-center gap-1.5 text-[11px] sm:text-xs ${
                        done || current
                          ? 'font-semibold text-[#14532D]'
                          : 'font-medium text-[#6B7280]'
                      }`}
                    >
                      <span
                        className={`flex h-[18px] w-[18px] items-center justify-center rounded-full text-[10px] font-bold ${
                          done
                            ? 'bg-[#15803D] text-white'
                            : current
                              ? 'border-[1.5px] border-[#15803D] bg-[#ECFDF5] text-[#15803D]'
                              : 'border border-[#D1D5DB]'
                        }`}
                      >
                        {done ? (
                          <Check className="h-[11px] w-[11px]" aria-hidden="true" />
                        ) : (
                          index + 1
                        )}
                      </span>
                      {label}
                    </li>
                  </Fragment>
                );
              })}
            </ol>
          )}
          <div className="flex shrink-0 items-center gap-3">
            {isBag && items.length > 0 && (
              <button
                type="button"
                onClick={onClearCart}
                className="py-1.5 text-xs font-bold text-[#DC2626] hover:underline"
              >
                Clear All
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              disabled={step === 'processing'}
              aria-label="Close cart"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F0FDF4] disabled:opacity-40"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {isBag && items.length === 0 && (
          <div className="flex flex-1 flex-col items-center justify-center p-7 text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-[18px] bg-[#ECFDF5] text-[#15803D]">
              <ShoppingBasket className="h-[30px] w-[30px]" aria-hidden="true" />
            </span>
            <h3 className="mt-3.5 text-[19px] font-bold text-[#111827]">Your basket is empty</h3>
            <p className="mt-1.5 text-[13px] text-[#4B5563]">
              Add items from local shops to see them here.
            </p>
            <button type="button" onClick={handleClose} className={`mt-[18px] !w-auto ${PRIMARY}`}>
              Browse Products
            </button>
          </div>
        )}

        {isBag && items.length > 0 && (
          <BagStep
            items={items}
            shops={shops}
            suggestions={suggestions}
            bill={bagBill}
            coupons={coupons}
            coupon={coupon}
            couponProblem={couponProblem}
            signedIn={!!account}
            onUpdateQuantity={onUpdateQuantity}
            onRemoveItem={onRemoveItem}
            onAddItem={onAddItem}
            onCouponChange={setCoupon}
            onContinue={() => {
              setStep('delivery');
              if (!account) onSignIn();
            }}
          />
        )}

        {step === 'delivery' && account && (
          <AddressStep
            summary={summary}
            addresses={addresses}
            addressId={addressId}
            onSelectAddress={setAddressId}
            onSaveAddress={async (address: NewAddress) => {
              const saved = await saveAddress(account.id, address);
              setAddresses((prev) => [saved, ...(prev ?? [])]);
              setAddressId(saved.id);
            }}
            onRemoveAddress={async (id) => {
              await removeAddress(id);
              const left = (addresses ?? []).filter((a) => a.id !== id);
              setAddresses(left);
              if (addressId === id) setAddressId(left[0]?.id ?? null);
            }}
            contact={contact}
            onContactChange={setContact}
            slot={slot}
            onSlotChange={setSlot}
            preferences={preferences}
            onPreferencesChange={setPreferences}
            note={note}
            onNoteChange={setNote}
            onContinue={() => setStep('payment')}
          />
        )}

        {step === 'payment' && (
          <PaymentStep
            summary={summary}
            destination={destination}
            onChangeDestination={() => {
              setProblem('');
              setStep('delivery');
            }}
            onTipChange={setTip}
            needsChange={needsChange}
            onNeedsChangeChange={setNeedsChange}
            problem={problem}
            onPlaceOrder={() => void handlePlaceOrder()}
          />
        )}

        {step === 'processing' && (
          <div
            role="status"
            className="flex flex-1 flex-col items-center justify-center bg-white p-7 text-center"
          >
            <LoaderCircle
              className="h-10 w-10 animate-spin text-[#15803D] motion-reduce:animate-none"
              aria-hidden="true"
            />
            <p className="mt-[18px] text-xl font-bold text-[#111827]">Placing your order…</p>
            <p className="mt-1.5 text-[13px] text-[#4B5563]">Checking stock with the shop</p>
          </div>
        )}

        {step === 'success' && (
          <ConfirmedStep
            count={placedIds.length}
            orders={placedOrders}
            onContinue={handleClose}
            onViewOrders={() => {
              handleClose();
              onViewOrders();
            }}
          />
        )}
      </aside>
    </div>
  );
}
