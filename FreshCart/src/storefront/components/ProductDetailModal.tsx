import { useEffect, useState } from 'react';
import { BadgeCheck, ChevronRight, Minus, Plus, Store, X } from 'lucide-react';
import { Product, Shop } from '../types/store';
import {
  CATEGORIES,
  formatRupees,
  getDiscountPercent,
} from '../data/mockStoreData';
import { ProductVisual } from './ProductVisual';

interface ProductDetailModalProps {
  product: Product | null;
  shop: Shop | null;
  initialVariantId: string | null;
  onClose: () => void;
  onAddToCart: (productId: string, variantId: string, quantity: number) => void;
  onFilterByShop: (shopId: string) => void;
}

/** At or below this many units the stock pill switches to an amber warning. */
const LOW_STOCK_THRESHOLD = 5;

export function ProductDetailModal({
  product,
  shop,
  initialVariantId,
  onClose,
  onAddToCart,
  onFilterByShop,
}: ProductDetailModalProps) {
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [quantity, setQuantity] = useState(1);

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
  const discountPct = getDiscountPercent(activeVariant.price, activeVariant.mrp);
  const categoryLabel =
    CATEGORIES.find((c) => c.id === product.primaryCategory)?.label ??
    'Groceries';

  const stock = Math.max(0, product.stockLeft);
  const isOutOfStock = stock === 0;
  const isLowStock = !isOutOfStock && stock <= LOW_STOCK_THRESHOLD;
  const description = product.description?.trim();
  const lineTotal = activeVariant.price * quantity;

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
        className="animate-sheet-up relative flex max-h-[92vh] w-full max-w-[820px] flex-col overflow-hidden rounded-t-3xl border border-[#E5E7EB] bg-white shadow-[0_24px_60px_-20px_rgba(17,24,39,0.35)] md:rounded-3xl"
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
          <div className="grid grid-cols-1 gap-6 p-5 sm:p-7 md:grid-cols-2 md:gap-8">
            {/* Left: image + seller card */}
            <div className="flex flex-col gap-4">
              <div className="relative aspect-square w-full overflow-hidden rounded-[18px] bg-[#F5F5F4]">
                <ProductVisual product={product} />
                {discountPct > 0 && (
                  <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold tabular-nums tracking-wide text-[#15803D] shadow-sm">
                    {discountPct}% OFF
                  </span>
                )}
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
                    {shop.verified && (
                      <BadgeCheck
                        className="h-4 w-4 shrink-0 text-[#15803D]"
                        aria-label="Verified shop"
                      />
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onFilterByShop(shop.id);
                      onClose();
                    }}
                    className="mt-0.5 inline-flex items-center gap-0.5 text-xs font-semibold text-[#15803D] transition-colors hover:text-[#166534]"
                  >
                    View all items from this shop
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>

            {/* Right: essential info, variants */}
            <div className="flex flex-col">
              <div className="pr-10">
                <span className="inline-flex rounded-full border border-[#BBF7D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-medium text-[#15803D]">
                  {categoryLabel}
                </span>
                <h2
                  id="quick-view-title"
                  className="mt-2.5 font-display text-2xl font-bold leading-tight tracking-tight text-[#111827] sm:text-[26px]"
                >
                  {product.name}
                </h2>

                <span
                  className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${
                    isOutOfStock
                      ? 'bg-[#FEF2F2] text-[#B91C1C]'
                      : isLowStock
                        ? 'bg-[#FFFBEB] text-[#B45309]'
                        : 'bg-[#ECFDF5] text-[#15803D]'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isOutOfStock
                        ? 'bg-[#DC2626]'
                        : isLowStock
                          ? 'bg-[#D97706]'
                          : 'bg-[#16A34A]'
                    }`}
                    aria-hidden="true"
                  />
                  {isOutOfStock
                    ? 'Out of Stock'
                    : isLowStock
                      ? `Low Stock • Only ${stock} left`
                      : `In Stock • ${stock} left`}
                </span>
              </div>

              {description && (
                <p className="mt-4 line-clamp-3 text-sm leading-relaxed text-[#4B5563]">
                  {description}
                </p>
              )}

              {/* Pack weight / variant cards */}
              <div className="mt-6">
                <p className="mb-2.5 text-sm font-semibold text-[#111827]">
                  Choose pack weight
                </p>
                <div
                  className="grid grid-cols-3 gap-2.5"
                  role="radiogroup"
                  aria-label="Pack weight"
                >
                  {product.variants.map((variant) => {
                    const isSelected = variant.id === activeVariant.id;
                    const perUnit = Math.round(
                      variant.price / variant.baseUnitQty
                    );
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => setSelectedVariantId(variant.id)}
                        className={`flex flex-col items-start rounded-xl border-2 px-3 py-2.5 text-left transition-colors ${
                          isSelected
                            ? 'border-[#15803D] bg-[#F0FDF4]'
                            : 'border-[#E5E7EB] bg-white hover:border-[#BBF7D0]'
                        }`}
                      >
                        <span className="text-sm font-bold tabular-nums text-[#111827]">
                          {variant.label}
                        </span>
                        <span className="mt-1 flex flex-wrap items-baseline gap-x-1.5">
                          <span className="text-base font-bold tabular-nums text-[#15803D]">
                            {formatRupees(variant.price)}
                          </span>
                          {variant.mrp > variant.price && (
                            <span className="text-xs tabular-nums text-[#9CA3AF] line-through">
                              {formatRupees(variant.mrp)}
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 text-[11px] tabular-nums text-[#6B7280]">
                          {formatRupees(perUnit)} / {variant.baseUnitLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Sticky bottom action bar */}
        <div className="flex items-center gap-3 border-t border-[#E5E7EB] bg-white px-5 py-4 sm:px-7">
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
              : `Add to Cart — ${formatRupees(lineTotal)}`}
          </button>
        </div>
      </div>
    </div>
  );
}
