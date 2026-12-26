import { useEffect, useState } from 'react';
import {
  Banknote,
  CheckCircle2,
  MapPin,
  Minus,
  Plus,
  ShoppingBasket,
  Smartphone,
  Store,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { CartItem, OrderRecord, PaymentMode } from '../types/store';
import {
  FREE_DELIVERY_THRESHOLD,
  HANDLING_FEE,
  STANDARD_DELIVERY_FEE,
  USER_PROFILE,
  formatRupees,
  getProductById,
  getShopById,
} from '../data/mockStoreData';
import { ProductVisual } from './ProductVisual';

interface CartDrawerModalProps {
  open: boolean;
  onClose: () => void;
  cartItems: CartItem[];
  onUpdateQuantity: (productId: string, variantId: string, delta: number) => void;
  onRemoveItem: (productId: string, variantId: string) => void;
  onClearCart: () => void;
  onRestoreSampleCart: () => void;
  onPlaceOrder: (order: OrderRecord) => void;
}

export function CartDrawerModal({
  open,
  onClose,
  cartItems,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onRestoreSampleCart,
  onPlaceOrder,
}: CartDrawerModalProps) {
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('upi');
  const [address, setAddress] = useState(USER_PROFILE.address);
  const [editingAddress, setEditingAddress] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState<OrderRecord | null>(null);

  useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const resolvedItems = cartItems
    .map((item) => {
      const product = getProductById(item.productId);
      if (!product) return null;
      const variant = product.variants.find((v) => v.id === item.variantId);
      if (!variant) return null;
      const shop = getShopById(product.shopId);
      return {
        ...item,
        product,
        variant,
        shop,
        lineMrp: variant.mrp * item.quantity,
        linePrice: variant.price * item.quantity,
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  const totalUnits = resolvedItems.reduce((sum, i) => sum + i.quantity, 0);
  const mrpTotal = resolvedItems.reduce((sum, i) => sum + i.lineMrp, 0);
  const subtotal = resolvedItems.reduce((sum, i) => sum + i.linePrice, 0);
  const productDiscount = Math.max(0, mrpTotal - subtotal);
  const qualifiesFreeDelivery = subtotal >= FREE_DELIVERY_THRESHOLD;
  const amountNeededForFree = Math.max(0, FREE_DELIVERY_THRESHOLD - subtotal);
  const deliveryFee =
    resolvedItems.length === 0
      ? 0
      : qualifiesFreeDelivery
        ? 0
        : STANDARD_DELIVERY_FEE;
  const handlingFee = resolvedItems.length === 0 ? 0 : HANDLING_FEE;
  const grandTotal = subtotal + deliveryFee + handlingFee;
  const progressPct = Math.min(
    100,
    Math.round((subtotal / FREE_DELIVERY_THRESHOLD) * 100)
  );

  function handleCheckout() {
    if (resolvedItems.length === 0) return;

    const otp = String(Math.floor(1000 + Math.random() * 9000));
    const orderId = `FC-${Math.floor(2100 + Math.random() * 7800)}`;

    const newOrder: OrderRecord = {
      orderId,
      placedAt: new Date().toLocaleTimeString('en-IN', {
        hour: 'numeric',
        minute: '2-digit',
      }),
      otp,
      paymentMode,
      address: address.trim() || USER_PROFILE.address,
      eta: '25 mins',
      itemCount: totalUnits,
      grandTotal,
      mrpTotal,
      discount: productDiscount,
      deliveryFee,
      handlingFee,
      items: resolvedItems.map((entry) => ({
        name: entry.product.name,
        variantLabel: entry.variant.packDescription,
        shopName: entry.shop.name,
        quantity: entry.quantity,
        lineTotal: entry.linePrice,
      })),
    };

    setOrderSuccess(newOrder);
    onPlaceOrder(newOrder);
  }

  function handleCloseDrawer() {
    setOrderSuccess(null);
    onClose();
  }

  return (
    <div
      className="animate-modal-fade fixed inset-0 z-50 flex items-end justify-center bg-[#111827]/45 backdrop-blur-[2px] md:items-stretch md:justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cart-drawer-title"
      onClick={handleCloseDrawer}
    >
      <aside
        className="animate-sheet-up md:animate-drawer-right flex h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl md:h-full md:max-w-[460px] md:rounded-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <h2
              id="cart-drawer-title"
              className="font-display text-xl font-bold text-[#111827]"
            >
              {orderSuccess ? 'Order Confirmed' : 'Your FreshCart'}
            </h2>
            {!orderSuccess && (
              <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[#15803D]">
                {totalUnits} {totalUnits === 1 ? 'item' : 'items'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {!orderSuccess && resolvedItems.length > 0 && (
              <button
                type="button"
                onClick={onClearCart}
                className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#DC2626] transition-colors hover:bg-[#FEF2F2]"
              >
                Clear All
              </button>
            )}
            <button
              type="button"
              onClick={handleCloseDrawer}
              aria-label="Close cart"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E5E7EB] text-[#111827] transition-colors hover:bg-[#F0FDF4] hover:text-[#15803D]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* ORDER SUCCESS STATE */}
        {orderSuccess ? (
          <div className="flex flex-1 flex-col overflow-y-auto px-5 py-6">
            <div className="rounded-2xl border border-[#BBF7D0] bg-[#ECFDF5] p-5 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#15803D] text-white">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <h3 className="mt-3 font-display text-xl font-bold text-[#14532D]">
                Preparing your farm-fresh basket
              </h3>
              <p className="mt-1 text-sm text-[#4B5563]">
                Order{' '}
                <span className="font-semibold tabular-nums text-[#111827]">
                  #{orderSuccess.orderId}
                </span>{' '}
                placed at {orderSuccess.placedAt} · Estimated arrival in{' '}
                <span className="font-semibold text-[#15803D]">
                  {orderSuccess.eta}
                </span>
              </p>

              {/* 4-Digit Delivery Verification OTP */}
              <div className="mt-4 rounded-xl border border-[#BBF7D0] bg-white p-4">
                <p className="text-xs font-medium text-[#4B5563]">
                  4-digit delivery verification OTP
                </p>
                <div
                  className="mt-2 flex items-center justify-center gap-2.5"
                  aria-label={`Delivery verification OTP ${orderSuccess.otp.split('').join(' ')}`}
                >
                  {orderSuccess.otp.split('').map((digit, idx) => (
                    <span
                      key={idx}
                      className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#16A34A] bg-[#F0FDF4] font-display text-xl font-bold tabular-nums text-[#14532D]"
                    >
                      {digit}
                    </span>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-[#4B5563]">
                  Share this code with your delivery partner at doorstep drop-off.
                </p>
              </div>
            </div>

            {/* Receipt Summary */}
            <div className="mt-5 rounded-2xl border border-[#E5E7EB] bg-white p-4">
              <h4 className="text-sm font-semibold text-[#111827]">
                Order Receipt
              </h4>
              <ul className="mt-3 divide-y divide-[#E5E7EB] text-sm">
                {orderSuccess.items.map((item, idx) => (
                  <li
                    key={`${item.name}-${idx}`}
                    className="flex items-start justify-between gap-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[#111827]">
                        {item.quantity} × {item.name}
                      </p>
                      <p className="truncate text-xs text-[#4B5563]">
                        {item.variantLabel} · {item.shopName}
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold tabular-nums text-[#111827]">
                      {formatRupees(item.lineTotal)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-3 border-t border-[#E5E7EB] pt-3 text-xs text-[#4B5563]">
                <div className="flex justify-between py-1">
                  <span>Payment Method</span>
                  <span className="font-semibold text-[#111827]">
                    {orderSuccess.paymentMode === 'upi'
                      ? 'UPI (Instant)'
                      : 'Cash on Delivery'}
                  </span>
                </div>
                <div className="flex justify-between gap-4 py-1">
                  <span className="shrink-0">Deliver to</span>
                  <span className="text-right font-medium text-[#111827]">
                    {orderSuccess.address}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between border-t border-[#E5E7EB] pt-2.5 text-base font-bold text-[#111827]">
                  <span>Total Paid</span>
                  <span className="tabular-nums text-[#15803D]">
                    {formatRupees(orderSuccess.grandTotal)}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-auto flex flex-col gap-2.5 pt-6">
              <button
                type="button"
                onClick={handleCloseDrawer}
                className="h-11 w-full rounded-xl bg-[#15803D] text-sm font-semibold text-white transition-colors hover:bg-[#166534]"
              >
                Continue Shopping
              </button>
              <button
                type="button"
                onClick={() => {
                  onRestoreSampleCart();
                  setOrderSuccess(null);
                }}
                className="h-10 w-full rounded-xl border border-[#E5E7EB] text-xs font-semibold text-[#4B5563] transition-colors hover:bg-[#FAFAF9] hover:text-[#111827]"
              >
                Restore sample basket
              </button>
            </div>
          </div>
        ) : resolvedItems.length === 0 ? (
          /* EMPTY CART STATE */
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#15803D]">
              <ShoppingBasket className="h-8 w-8" aria-hidden="true" />
            </div>
            <h3 className="mt-4 font-display text-xl font-bold text-[#111827]">
              Your basket is empty
            </h3>
            <p className="mt-1.5 max-w-xs text-sm text-[#4B5563]">
              Add fresh vegetables, single-origin rice, or wood-pressed oils from
              trusted Thrissur shops.
            </p>
            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={handleCloseDrawer}
                className="h-10 rounded-xl bg-[#15803D] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#166534]"
              >
                Browse Products
              </button>
              <button
                type="button"
                onClick={onRestoreSampleCart}
                className="h-10 rounded-xl border border-[#15803D] bg-white px-5 text-sm font-semibold text-[#15803D] transition-colors hover:bg-[#F0FDF4]"
              >
                Load Sample Items
              </button>
            </div>
          </div>
        ) : (
          /* POPULATED CART VIEW */
          <>
            <div className="flex-1 overflow-y-auto px-5 py-4">
              {/* Free Delivery Progress Bar */}
              <div className="rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#14532D]">
                  <Truck className="h-4 w-4 shrink-0 text-[#15803D]" aria-hidden="true" />
                  {qualifiesFreeDelivery ? (
                    <span>You unlocked FREE doorstep delivery!</span>
                  ) : (
                    <span>
                      Add{' '}
                      <span className="tabular-nums text-[#15803D]">
                        {formatRupees(amountNeededForFree)}
                      </span>{' '}
                      more for FREE delivery
                    </span>
                  )}
                </div>
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#DCFCE7]">
                  <div
                    className="h-full rounded-full bg-[#15803D] transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-[#4B5563]">
                  <span>{formatRupees(subtotal)} added</span>
                  <span>Free at {formatRupees(FREE_DELIVERY_THRESHOLD)}</span>
                </div>
              </div>

              {/* Itemized Cart List */}
              <ul className="mt-4 divide-y divide-[#E5E7EB]">
                {resolvedItems.map((entry) => (
                  <li
                    key={`${entry.productId}-${entry.variantId}`}
                    className="flex gap-3.5 py-4"
                  >
                    <div className="h-[72px] w-[72px] shrink-0 overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#FAFAF9]">
                      <ProductVisual product={entry.product} />
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-semibold text-[#111827]">
                            {entry.product.name}
                          </h3>
                          <p className="mt-0.5 truncate text-xs text-[#4B5563]">
                            {entry.variant.packDescription}
                          </p>
                          <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] font-medium text-[#15803D]">
                            <Store className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span className="truncate">{entry.shop.name}</span>
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            onRemoveItem(entry.productId, entry.variantId)
                          }
                          aria-label={`Remove ${entry.product.name}`}
                          className="rounded-lg p-1.5 text-[#6B7280] transition-colors hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <div className="flex h-8 items-center overflow-hidden rounded-lg border border-[#16A34A] bg-[#F0FDF4]">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateQuantity(
                                entry.productId,
                                entry.variantId,
                                -1
                              )
                            }
                            aria-label={`Decrease quantity of ${entry.product.name}`}
                            className="flex h-full w-8 items-center justify-center text-[#15803D] transition-colors hover:bg-[#DCFCE7]"
                          >
                            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <span className="w-7 text-center text-xs font-bold tabular-nums text-[#14532D]">
                            {entry.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateQuantity(
                                entry.productId,
                                entry.variantId,
                                1
                              )
                            }
                            aria-label={`Increase quantity of ${entry.product.name}`}
                            className="flex h-full w-8 items-center justify-center bg-[#15803D] text-white transition-colors hover:bg-[#166534]"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="text-right">
                          <div className="text-sm font-bold tabular-nums text-[#111827]">
                            {formatRupees(entry.linePrice)}
                          </div>
                          <div className="text-[11px] tabular-nums text-[#6B7280]">
                            {formatRupees(entry.variant.price)} each
                            {entry.variant.mrp > entry.variant.price && (
                              <span className="ml-1 line-through">
                                {formatRupees(entry.variant.mrp)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>

              {/* Complete Price & Bill Breakdown Card */}
              <div className="mt-2 rounded-2xl border border-[#E5E7EB] bg-[#FAFAF9] p-4">
                <h3 className="text-sm font-semibold text-[#111827]">
                  Bill Details
                </h3>

                <dl className="mt-3 space-y-2.5 text-sm">
                  <div className="flex items-center justify-between text-[#4B5563]">
                    <dt>Item Total (MRP)</dt>
                    <dd className="font-medium tabular-nums text-[#111827]">
                      {formatRupees(mrpTotal)}
                    </dd>
                  </div>

                  <div className="flex items-center justify-between text-[#15803D]">
                    <dt>Product Discount</dt>
                    <dd className="font-semibold tabular-nums">
                      -{formatRupees(productDiscount)}
                    </dd>
                  </div>

                  <div className="flex items-center justify-between text-[#4B5563]">
                    <dt>Delivery Fee</dt>
                    <dd className="font-semibold tabular-nums">
                      {deliveryFee === 0 ? (
                        <span className="text-[#15803D]">FREE</span>
                      ) : (
                        <span className="text-[#111827]">
                          {formatRupees(deliveryFee)}
                        </span>
                      )}
                    </dd>
                  </div>

                  <div className="flex items-center justify-between text-[#4B5563]">
                    <dt>Handling / Platform Fee</dt>
                    <dd className="font-medium tabular-nums text-[#111827]">
                      {formatRupees(handlingFee)}
                    </dd>
                  </div>

                  <div className="flex items-center justify-between border-t border-[#E5E7EB] pt-3">
                    <dt className="text-base font-bold text-[#111827]">
                      Grand Total
                    </dt>
                    <dd className="text-lg font-bold tabular-nums text-[#111827]">
                      {formatRupees(grandTotal)}
                    </dd>
                  </div>
                </dl>

                {productDiscount > 0 && (
                  <p className="mt-3 rounded-lg bg-[#ECFDF5] px-3 py-2 text-xs font-medium text-[#14532D]">
                    You are saving {formatRupees(productDiscount)} on this order
                    {deliveryFee === 0 ? ' plus free delivery!' : '.'}
                  </p>
                )}
              </div>
            </div>

            {/* Sticky Checkout Footer */}
            <div className="border-t border-[#E5E7EB] bg-white px-5 py-4 shadow-[0_-4px_16px_rgba(17,24,39,0.04)]">
              {/* Delivery Address Summary */}
              <div className="mb-3 rounded-xl border border-[#E5E7EB] bg-[#FAFAF9] p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2">
                    <MapPin
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]"
                      aria-hidden="true"
                    />
                    {editingAddress ? (
                      <input
                        type="text"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        onBlur={() => setEditingAddress(false)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') setEditingAddress(false);
                        }}
                        autoFocus
                        aria-label="Delivery address"
                        className="w-full rounded-md border border-[#16A34A] bg-white px-2 py-1 text-xs text-[#111827] focus:outline-none"
                      />
                    ) : (
                      <p className="truncate text-xs leading-snug text-[#4B5563]">
                        <span className="font-semibold text-[#111827]">
                          Delivering to:
                        </span>{' '}
                        {address}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingAddress((prev) => !prev)}
                    className="shrink-0 text-xs font-semibold text-[#15803D] hover:underline"
                  >
                    {editingAddress ? 'Save' : 'Edit'}
                  </button>
                </div>
              </div>

              {/* Payment Mode Selector */}
              <div
                className="mb-3 grid grid-cols-2 gap-2"
                role="radiogroup"
                aria-label="Select payment method"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={paymentMode === 'upi'}
                  onClick={() => setPaymentMode('upi')}
                  className={`flex h-10 items-center justify-center gap-2 rounded-xl border text-xs font-semibold transition-colors ${
                    paymentMode === 'upi'
                      ? 'border-[#16A34A] bg-[#F0FDF4] text-[#15803D]'
                      : 'border-[#E5E7EB] bg-white text-[#4B5563] hover:bg-[#FAFAF9]'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>UPI</span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={paymentMode === 'cod'}
                  onClick={() => setPaymentMode('cod')}
                  className={`flex h-10 items-center justify-center gap-2 rounded-xl border text-xs font-semibold transition-colors ${
                    paymentMode === 'cod'
                      ? 'border-[#16A34A] bg-[#F0FDF4] text-[#15803D]'
                      : 'border-[#E5E7EB] bg-white text-[#4B5563] hover:bg-[#FAFAF9]'
                  }`}
                >
                  <Banknote className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Cash on Delivery</span>
                </button>
              </div>

              {/* Primary Checkout CTA */}
              <button
                type="button"
                onClick={handleCheckout}
                className="flex h-12 w-full items-center justify-center rounded-xl bg-[#15803D] px-5 text-sm font-bold tabular-nums text-white transition-colors hover:bg-[#166534] active:scale-[0.99]"
              >
                Place Order • {formatRupees(grandTotal)}
              </button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
