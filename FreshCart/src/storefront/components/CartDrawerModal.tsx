import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Minus,
  Plus,
  ShoppingBasket,
  Store,
  Trash2,
  Truck,
  X,
} from 'lucide-react';

import { deliveryCharge, FREE_DELIVERY_THRESHOLD, Order } from '@/lib/orders';

import { Account } from '../data/account';
import { formatRupees } from '../data/mockStoreData';
import { CartItem, Catalog } from '../types/store';
import { CheckoutForm } from './CheckoutForm';
import { PRIMARY_BUTTON_CLASS } from './formStyles';
import { ProductVisual } from './ProductVisual';

interface CartDrawerModalProps {
  open: boolean;
  onClose: () => void;
  catalog: Catalog;
  cartItems: CartItem[];
  onUpdateQuantity: (productId: string, variantId: string, delta: number) => void;
  onRemoveItem: (productId: string, variantId: string) => void;
  onClearCart: () => void;
  /** null when nobody is signed in. */
  account: Account | null;
  orders: Order[] | null;
  onSignIn: () => void;
  onOrdered: () => void;
  onViewOrders: () => void;
  onCartOutdated: () => void;
}

export function CartDrawerModal({
  open,
  onClose,
  catalog,
  cartItems,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  account,
  orders,
  onSignIn,
  onOrdered,
  onViewOrders,
  onCartOutdated,
}: CartDrawerModalProps) {
  const [checkingOut, setCheckingOut] = useState(false);
  /** How many orders were just placed, one per shop. */
  const [placedCount, setPlacedCount] = useState(0);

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
      const product = catalog.products.find((p) => p.id === item.productId);
      if (!product) return null;
      const variant = product.variants.find((v) => v.id === item.variantId);
      if (!variant) return null;
      const shop = catalog.shops.find((s) => s.id === product.shopId);
      if (!shop) return null;
      return {
        ...item,
        product,
        variant,
        shop,
        linePrice: variant.price * item.quantity,
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  const totalUnits = resolvedItems.reduce((sum, i) => sum + i.quantity, 0);
  const subtotal = resolvedItems.reduce((sum, i) => sum + i.linePrice, 0);
  // Each shop is its own order with its own delivery.
  const shopTotals = new Map<string, { name: string; subtotal: number }>();
  for (const entry of resolvedItems) {
    const shopTotal = shopTotals.get(entry.shop.id) ?? { name: entry.shop.name, subtotal: 0 };
    shopTotal.subtotal += entry.linePrice;
    shopTotals.set(entry.shop.id, shopTotal);
  }
  const shops = [...shopTotals.values()];
  const deliveryFee = shops.reduce(
    (sum, shop) => sum + deliveryCharge(shop.subtotal, 'delivery'),
    0
  );
  const shopBelowFree = shops.find((shop) => shop.subtotal < FREE_DELIVERY_THRESHOLD);
  const progressPct = shopBelowFree
    ? Math.round((shopBelowFree.subtotal / FREE_DELIVERY_THRESHOLD) * 100)
    : 100;
  const showCheckout = checkingOut && !!account && resolvedItems.length > 0;

  function handleCloseDrawer() {
    setPlacedCount(0);
    setCheckingOut(false);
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
            {showCheckout && placedCount === 0 && (
              <button
                type="button"
                onClick={() => setCheckingOut(false)}
                aria-label="Back to cart"
                className="-ml-1.5 flex h-9 w-9 items-center justify-center rounded-full text-[#111827] hover:bg-[#F0FDF4]"
              >
                <ArrowLeft className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
            <h2 id="cart-drawer-title" className="font-display text-xl font-bold text-[#111827]">
              {placedCount > 0 ? 'Order Placed' : showCheckout ? 'Checkout' : 'Your FreshCart'}
            </h2>
            {placedCount === 0 && !showCheckout && (
              <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[#15803D]">
                {totalUnits} {totalUnits === 1 ? 'item' : 'items'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {placedCount === 0 && !showCheckout && resolvedItems.length > 0 && (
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

        {placedCount > 0 ? (
          <div
            className="flex flex-1 flex-col items-center justify-center px-6 py-8 text-center"
            role="status"
          >
            <CheckCircle2 className="h-14 w-14 text-[#15803D]" aria-hidden="true" />
            <h3 className="mt-4 font-display text-xl font-bold text-[#111827]">
              {placedCount === 1
                ? 'Your order is with the shop'
                : `${placedCount} orders sent, one to each shop`}
            </h3>
            <p className="mt-2 max-w-xs text-sm text-[#4B5563]">
              You will see when the shop accepts it in My Orders. You pay in cash, nothing has been
              charged.
            </p>
            <div className="mt-7 w-full max-w-xs space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  handleCloseDrawer();
                  onViewOrders();
                }}
                className={PRIMARY_BUTTON_CLASS}
              >
                View My Orders
              </button>
              <button
                type="button"
                onClick={handleCloseDrawer}
                className="h-12 w-full rounded-xl text-sm font-semibold text-[#15803D] hover:bg-[#F0FDF4]"
              >
                Continue Shopping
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
              Add items from local shops to see them here.
            </p>
            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={handleCloseDrawer}
                className="h-10 rounded-xl bg-[#15803D] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#166534]"
              >
                Browse Products
              </button>
            </div>
          </div>
        ) : showCheckout ? (
          <CheckoutForm
            account={account}
            lastOrder={orders?.[0]}
            items={resolvedItems.map(({ variantId, quantity }) => ({ variantId, quantity }))}
            shopSubtotals={shops.map((shop) => shop.subtotal)}
            onOrdered={(orderIds) => {
              setPlacedCount(orderIds.length);
              setCheckingOut(false);
              onOrdered();
            }}
            onCartOutdated={onCartOutdated}
          />
        ) : (
          /* POPULATED CART VIEW */
          <>
            <div className="flex-1 overflow-y-auto px-5 py-4">
              {/* Free Delivery Progress Bar */}
              <div className="rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#14532D]">
                  <Truck className="h-4 w-4 shrink-0 text-[#15803D]" aria-hidden="true" />
                  {!shopBelowFree ? (
                    <span>You unlocked FREE doorstep delivery!</span>
                  ) : (
                    <span>
                      Add{' '}
                      <span className="tabular-nums text-[#15803D]">
                        {formatRupees(FREE_DELIVERY_THRESHOLD - shopBelowFree.subtotal)}
                      </span>{' '}
                      more {shops.length > 1 && `from ${shopBelowFree.name} `}for FREE delivery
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
                  <span>{formatRupees(shopBelowFree?.subtotal ?? subtotal)} added</span>
                  <span>Free at {formatRupees(FREE_DELIVERY_THRESHOLD)}</span>
                </div>
              </div>

              {/* Itemized Cart List */}
              <ul className="mt-4 divide-y divide-[#E5E7EB]">
                {resolvedItems.map((entry) => (
                  <li key={`${entry.productId}-${entry.variantId}`} className="flex gap-3.5 py-4">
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
                            {entry.variant.label}
                          </p>
                          <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] font-medium text-[#15803D]">
                            <Store className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span className="truncate">{entry.shop.name}</span>
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => onRemoveItem(entry.productId, entry.variantId)}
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
                            onClick={() => onUpdateQuantity(entry.productId, entry.variantId, -1)}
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
                            onClick={() => onUpdateQuantity(entry.productId, entry.variantId, 1)}
                            disabled={entry.quantity >= entry.variant.stock}
                            aria-label={`Increase quantity of ${entry.product.name}`}
                            className="disabled:opacity-40 flex h-full w-8 items-center justify-center bg-[#15803D] text-white transition-colors hover:bg-[#166534]"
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
                          </div>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>

              {/* Complete Price & Bill Breakdown Card */}
              <div className="mt-2 rounded-2xl border border-[#E5E7EB] bg-[#FAFAF9] p-4">
                <h3 className="text-sm font-semibold text-[#111827]">Bill Details</h3>

                <dl className="mt-3 space-y-2.5 text-sm">
                  <div className="flex items-center justify-between text-[#4B5563]">
                    <dt>Item Total</dt>
                    <dd className="font-medium tabular-nums text-[#111827]">
                      {formatRupees(subtotal)}
                    </dd>
                  </div>

                  <div className="flex items-center justify-between text-[#4B5563]">
                    <dt>Delivery Fee{shops.length > 1 && ` (${shops.length} shops)`}</dt>
                    <dd className="font-semibold tabular-nums">
                      {deliveryFee === 0 ? (
                        <span className="text-[#15803D]">FREE</span>
                      ) : (
                        <span className="text-[#111827]">{formatRupees(deliveryFee)}</span>
                      )}
                    </dd>
                  </div>

                  <div className="flex items-center justify-between border-t border-[#E5E7EB] pt-3">
                    <dt className="text-base font-bold text-[#111827]">Grand Total</dt>
                    <dd className="text-lg font-bold tabular-nums text-[#111827]">
                      {formatRupees(subtotal + deliveryFee)}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>

            {/* Sticky Checkout Footer */}
            <div className="border-t border-[#E5E7EB] bg-white px-5 py-4 shadow-[0_-4px_16px_rgba(17,24,39,0.04)]">
              <button
                type="button"
                onClick={() => {
                  setCheckingOut(true);
                  if (!account) onSignIn();
                }}
                className={PRIMARY_BUTTON_CLASS}
              >
                {account ? 'Checkout' : 'Sign in to order'} • {formatRupees(subtotal + deliveryFee)}
              </button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
