import { useEffect, useState } from 'react';
import {
  BadgeCheck,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Store,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { DELIVERY_SLOTS, FREE_DELIVERY_THRESHOLD } from '@/lib/orders';
import { formatAddress } from '../data/addresses';
import { AddressBook } from '../data/useAddressBook';
import { Product, Shop } from '../types/store';
import { bulkOffers, lineTotal } from '../data/bulkPrice';
import { formatRupees } from '../data/mockStoreData';
import { ProductVisual } from './ProductVisual';

interface ProductDetailModalProps {
  product: Product | null;
  shop: Shop | null;
  initialVariantId: string | null;
  /** What the cart already holds from this shop. */
  shopTotalInCart: number;
  addressBook: AddressBook;
  onClose: () => void;
  onAddToCart: (productId: string, variantId: string, quantity: number) => void;
}

/** At or below this many units the stock pill switches to an amber warning. */
const LOW_STOCK_THRESHOLD = 5;

const EXPRESS_ETA = DELIVERY_SLOTS[0].eta;

export function ProductDetailModal({
  product,
  shop,
  initialVariantId,
  shopTotalInCart,
  addressBook,
  onClose,
  onAddToCart,
}: ProductDetailModalProps) {
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [choosingAddress, setChoosingAddress] = useState(false);

  useEffect(() => {
    if (!product) return;
    const defaultId =
      initialVariantId &&
      product.variants.some((v) => v.id === initialVariantId)
        ? initialVariantId
        : (product.variants[product.defaultVariantIndex]?.id ??
          product.variants[0].id);
    setSelectedVariantId(defaultId);
    setQuantity(1);
    setChoosingAddress(false);
  }, [product, initialVariantId]);

  useEffect(() => {
    if (!product) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [product, onClose]);

  if (!product || !shop) return null;

  const activeVariant =
    product.variants.find((v) => v.id === selectedVariantId) ??
    product.variants[0];
  const stock = activeVariant.stock;
  const isOutOfStock = stock === 0;
  const isLowStock = !isOutOfStock && stock <= LOW_STOCK_THRESHOLD;
  const description = product.description?.trim();
  const linePrice = lineTotal(activeVariant, quantity);
  const offers = bulkOffers(activeVariant);
  const shopTotal = shopTotalInCart + (isOutOfStock ? 0 : linePrice);
  const missingForFree = Math.max(0, FREE_DELIVERY_THRESHOLD - shopTotal);
  const { addresses, selected } = addressBook;

  const facts = [
    {
      label: 'Unit rate',
      value: formatRupees(activeVariant.unitPrice?.price ?? activeVariant.price),
      suffix: `/${activeVariant.unitPrice?.per ?? 'pack'}`,
    },
    { label: 'Pack size', value: activeVariant.label.replace(/ pack$/i, '') },
    { label: 'Dispatch', value: 'Same day' },
  ];
  const services = [
    { title: 'Approved shop', detail: shop.district || shop.name, Icon: ShieldCheck },
    { title: 'Fast delivery', detail: `In ${EXPRESS_ETA}`, Icon: Truck },
    { title: 'Collect from shop', detail: 'No delivery fee', Icon: ShoppingBag },
    { title: 'Easy payment', detail: 'Cash on Delivery', Icon: Wallet },
  ];

  function handleConfirmAdd() {
    if (!product || isOutOfStock) return;
    onAddToCart(product.id, activeVariant.id, quantity);
    onClose();
  }

  return (
    <div
      className="animate-modal-fade fixed inset-0 z-50 flex items-end justify-center bg-[rgba(17,24,39,0.45)] backdrop-blur-sm md:items-center md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-view-title"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up relative flex max-h-[92vh] w-full max-w-[900px] flex-col overflow-hidden rounded-t-3xl border border-[#E5E7EB] bg-white shadow-[0_24px_60px_-20px_rgba(17,24,39,0.35)] md:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close product quick view"
          className="absolute right-4 top-4 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-[#E5E7EB] bg-white text-[#111827] shadow-sm transition-colors hover:border-[#BBF7D0] hover:bg-[#F0FDF4] hover:text-[#15803D]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto">
          <div className="grid grid-cols-1 gap-6 p-5 sm:p-[30px] md:grid-cols-[minmax(0,333fr)_minmax(0,477fr)] md:gap-[30px]">
            {/* Left: image + seller card */}
            <div className="flex flex-col gap-4">
              <div className="relative isolate aspect-square w-full overflow-hidden rounded-[18px] bg-[#F3F6F4] md:aspect-auto md:min-h-[340px] md:flex-1">
                {/* Multiply lets the tint show through a photo with a white background. */}
                <ProductVisual product={product} className="absolute inset-0 !object-contain p-1 mix-blend-multiply" />
              </div>

              <div className="flex items-center gap-3 rounded-2xl border border-[#E5E7EB] p-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#15803D]">
                  <Store className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1 text-sm text-[#4B5563]">
                    <span className="truncate">
                      Sold by{' '}
                      <span className="font-semibold text-[#111827]">
                        {shop.name}
                      </span>
                    </span>
                    <BadgeCheck
                      className="h-4 w-4 shrink-0 text-[#15803D]"
                      aria-label="Approved shop"
                    />
                  </p>
                </div>
              </div>
            </div>

            {/* Right: essential info, variants */}
            <div className="flex flex-col gap-4 md:pr-[30px]">
              <div className="pr-10 md:pr-6">
                <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-[#4B5563]">
                  {product.category}
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-medium tabular-nums ${
                      isOutOfStock
                        ? 'text-[#B91C1C]'
                        : isLowStock
                          ? 'text-[#B45309]'
                          : 'text-[#15803D]'
                    }`}
                  >
                    {isOutOfStock
                      ? 'Out of Stock'
                      : isLowStock
                        ? `Low Stock · Only ${stock} left`
                        : `In Stock · ${stock} left`}
                  </span>
                </p>
                <h2
                  id="quick-view-title"
                  className="mt-1 font-sans text-[28px] font-bold leading-tight tracking-tight text-[#111827] sm:text-[31px]"
                >
                  {product.name}
                </h2>
                {description && (
                  <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-[#4B5563]">
                    {description}
                  </p>
                )}
              </div>

              <div>
                <p className="mb-2.5 text-[13px] font-semibold text-[#111827]">
                  Choose pack weight
                </p>
                <div
                  className="grid grid-cols-2 gap-[11px] sm:grid-cols-3"
                  role="radiogroup"
                  aria-label="Pack weight"
                >
                  {product.variants.map((variant) => {
                    const isSelected = variant.id === activeVariant.id;
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => {
                          setSelectedVariantId(variant.id);
                          setQuantity(1);
                        }}
                        className={`flex flex-col items-start rounded-xl border px-[15px] py-3 text-left tabular-nums transition-colors ${
                          isSelected
                            ? 'border-[#15803D] bg-[#F4FAF6]'
                            : 'border-[#E5E7EB] bg-white hover:border-[#BBF7D0]'
                        }`}
                      >
                        <span className="text-[13px] font-semibold text-[#111827]">
                          {variant.label}
                        </span>
                        <span className="mt-0.5 text-[15px] font-bold text-[#15803D]">
                          {formatRupees(variant.price)}
                        </span>
                        {variant.stock === 0 && (
                          <span className="text-[11px] text-[#6B7280]">
                            Out of stock
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {offers.length > 0 && (
                <ul
                  aria-label="Bulk prices"
                  className="space-y-1 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-[14px] py-2.5 text-[13px] tabular-nums text-[#14532D]"
                >
                  {offers.map(({ lots, price }) => (
                    <li key={lots} className="flex flex-wrap justify-between gap-x-3">
                      <span className="font-medium">Buy {lots} or more</span>
                      <span>
                        <strong className="font-bold">{formatRupees(price)}</strong> each, save{' '}
                        {formatRupees(Math.round((activeVariant.price - price) * 100) / 100)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <dl className="mt-1 grid grid-cols-3 divide-x divide-[#E5E7EB] rounded-xl bg-[#F6F8F7] py-2.5">
                {facts.map(({ label, value, suffix }) => (
                  <div key={label} className="min-w-0 px-3 sm:px-[14px]">
                    <dt className="text-[11px] text-[#4B5563]">{label}</dt>
                    <dd className="mt-0.5 break-words text-[13px] font-semibold tabular-nums text-[#111827]">
                      {value}
                      {suffix && (
                        <span className="text-[11px] font-normal text-[#4B5563]">
                          {suffix}
                        </span>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>

              <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#E5E7EB]">
                {services.map(({ title, detail, Icon }) => (
                  <li key={title} className="flex gap-2.5 bg-white px-3 py-2.5 sm:px-[14px]">
                    <Icon
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#15803D]"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-[#111827]">{title}</p>
                      <p className="break-words text-xs text-[#4B5563]">{detail}</p>
                    </div>
                  </li>
                ))}
              </ul>

              <div>
                <p className="flex items-center justify-between gap-2 text-xs text-[#374151]">
                  Free delivery on orders over {formatRupees(FREE_DELIVERY_THRESHOLD)}
                  <span className="shrink-0 font-semibold tabular-nums text-[#15803D]">
                    {missingForFree > 0
                      ? `${formatRupees(missingForFree)} to go`
                      : 'Unlocked'}
                  </span>
                </p>
                <div className="mt-2 h-[5px] overflow-hidden rounded-full bg-[#E7F3EB]">
                  <div
                    className="h-full rounded-full bg-[#15803D] transition-[width] duration-300"
                    style={{
                      width: `${Math.min(100, (shopTotal / FREE_DELIVERY_THRESHOLD) * 100)}%`,
                    }}
                  />
                </div>

                <div className="mt-3 rounded-xl bg-[#F6F8F7] px-[14px] py-2.5 text-xs text-[#374151]">
                  <div className="flex items-center gap-2">
                    <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <p className="min-w-0 flex-1">
                      Delivering to{' '}
                      <b className="font-semibold text-[#111827]">
                        {selected?.pincode ?? 'your address'}
                      </b>
                      <span className="text-[#4B5563]"> · {EXPRESS_ETA}</span>
                    </p>
                    {selected && (
                      <button
                        type="button"
                        aria-expanded={choosingAddress}
                        onClick={() => setChoosingAddress(!choosingAddress)}
                        className="-my-1 shrink-0 py-1 font-semibold text-[#15803D] hover:underline"
                      >
                        {choosingAddress ? 'Close' : 'Change'}
                      </button>
                    )}
                  </div>
                  {choosingAddress && (
                    <div className="mt-2 border-t border-[#E5E7EB] pt-1.5">
                      <div role="radiogroup" aria-label="Delivery address">
                        {addresses?.map((address) => (
                          <button
                            key={address.id}
                            type="button"
                            role="radio"
                            aria-checked={address.id === selected?.id}
                            onClick={() => {
                              addressBook.select(address.id);
                              setChoosingAddress(false);
                            }}
                            className={`block w-full truncate rounded-md py-1.5 text-left hover:text-[#15803D] ${
                              address.id === selected?.id ? 'font-semibold text-[#15803D]' : ''
                            }`}
                          >
                            {address.label}: {formatAddress(address)}
                          </button>
                        ))}
                      </div>
                      <p className="mt-1 text-[11px] text-[#4B5563]">
                        You can add a new address at checkout.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Sticky bottom action bar */}
        <div className="flex items-center gap-3 border-t border-[#E5E7EB] bg-white px-5 py-[15px] sm:px-[30px]">
          <div className="flex h-12 shrink-0 items-center rounded-xl border border-[#E5E7EB]">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              disabled={isOutOfStock || quantity <= 1}
              aria-label="Decrease quantity"
              className="flex h-full w-11 items-center justify-center text-[#111827] transition-colors hover:text-[#15803D] disabled:text-[#D1D5DB]"
            >
              <Minus className="h-4 w-4" aria-hidden="true" />
            </button>
            <span
              className="w-8 text-center text-sm font-bold tabular-nums text-[#111827]"
              aria-live="polite"
            >
              {quantity}
            </span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(stock, q + 1))}
              disabled={isOutOfStock || quantity >= stock}
              aria-label="Increase quantity"
              className="flex h-full w-11 items-center justify-center text-[#111827] transition-colors hover:text-[#15803D] disabled:text-[#D1D5DB]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleConfirmAdd}
            disabled={isOutOfStock}
            className="flex h-12 flex-1 items-center justify-center rounded-xl bg-[#15803D] px-5 text-sm font-semibold tabular-nums text-white transition-colors hover:bg-[#166534] active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-[#E5E7EB] disabled:text-[#6B7280] disabled:active:scale-100"
          >
            {isOutOfStock
              ? 'Out of Stock'
              : `Add to Cart — ${formatRupees(linePrice)}`}
          </button>
        </div>
      </div>
    </div>
  );
}
