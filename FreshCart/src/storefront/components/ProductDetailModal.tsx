import { useEffect, useState } from 'react';
import {
  BadgeCheck,
  ChevronDown,
  Clock,
  Leaf,
  Minus,
  Plus,
  Star,
  Store,
  X,
} from 'lucide-react';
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

type AccordionKey = 'description' | 'storage' | 'nutrition';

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
  const [openSection, setOpenSection] = useState<AccordionKey | null>(
    'description'
  );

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
    setOpenSection('description');
  }, [product, initialVariantId]);

  useEffect(() => {
    if (!product) return;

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
  }, [product, onClose]);

  if (!product || !shop) return null;

  const activeVariant =
    product.variants.find((v) => v.id === selectedVariantId) ??
    product.variants[0];
  const discountPct = getDiscountPercent(activeVariant.price, activeVariant.mrp);
  const categoryLabel =
    CATEGORIES.find((c) => c.id === product.primaryCategory)?.label ??
    'Groceries';

  const unitPrices = product.variants.map((v) => ({
    id: v.id,
    perUnit: v.price / v.baseUnitQty,
  }));
  const lowestPerUnit = Math.min(...unitPrices.map((u) => u.perUnit));

  function handleConfirmAdd() {
    if (!product) return;
    onAddToCart(product.id, activeVariant.id, quantity);
    onClose();
  }

  function toggleSection(section: AccordionKey) {
    setOpenSection((prev) => (prev === section ? null : section));
  }

  const lineTotal = activeVariant.price * quantity;

  return (
    <div
      className="animate-modal-fade fixed inset-0 z-50 flex items-end justify-center bg-[#111827]/45 backdrop-blur-[2px] md:items-center md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-view-title"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up relative flex max-h-[92vh] w-full max-w-[920px] flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl md:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close product quick view"
          className="absolute right-4 top-4 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-[#E5E7EB] bg-white/95 text-[#111827] shadow-sm transition-colors hover:bg-[#F0FDF4] hover:text-[#15803D]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto">
          <div className="grid grid-cols-1 md:grid-cols-12">
            {/* Left Column: High-Res Visual + Shop Info Card */}
            <div className="flex flex-col gap-4 bg-[#FAFAF9] p-4 sm:p-6 md:col-span-5 md:border-r md:border-[#E5E7EB]">
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white md:aspect-square">
                <ProductVisual product={product} />
                {discountPct > 0 && (
                  <span className="absolute left-3 top-3 rounded-lg bg-[#15803D] px-2.5 py-1 text-xs font-semibold tabular-nums text-white shadow-sm">
                    {discountPct}% OFF
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 text-xs font-medium text-[#15803D]">
                <Leaf className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{product.freshnessNote}</span>
              </div>

              {/* Shop Info Card */}
              <div className="rounded-xl border border-[#BBF7D0] bg-[#ECFDF5] p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                      <Store className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Sold by</span>
                    </div>
                    <p className="mt-0.5 flex items-center gap-1 truncate text-sm font-semibold text-[#111827]">
                      <span className="truncate">{shop.name}</span>
                      {shop.verified && (
                        <BadgeCheck
                          className="h-4 w-4 shrink-0 text-[#15803D]"
                          aria-label="Verified shop"
                        />
                      )}
                    </p>
                  </div>

                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-white px-2 py-0.5 text-xs font-semibold tabular-nums text-[#111827]">
                    <Star
                      className="h-3 w-3 fill-[#D97706] text-[#D97706]"
                      aria-hidden="true"
                    />
                    {shop.rating.toFixed(1)}
                  </span>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#4B5563]">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3 text-[#15803D]" aria-hidden="true" />
                    {shop.deliveryEta}
                  </span>
                  <span aria-hidden="true">•</span>
                  <span className="font-medium tabular-nums text-[#14532D]">
                    Live Stock: {product.stockLeft} left
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onFilterByShop(shop.id);
                    onClose();
                  }}
                  className="mt-3 text-xs font-semibold text-[#15803D] underline underline-offset-4 transition-colors hover:text-[#166534]"
                >
                  View all items from {shop.shortName}
                </button>
              </div>
            </div>

            {/* Right Column: Complete Details & Variant Selector */}
            <div className="flex flex-col p-5 sm:p-6 md:col-span-7">
              <div className="pr-8">
                <p className="text-xs font-medium text-[#15803D]">
                  {categoryLabel}
                </p>
                <h2
                  id="quick-view-title"
                  className="mt-1 font-display text-2xl font-bold tracking-tight text-[#111827]"
                >
                  {product.name}
                </h2>
                <p className="mt-0.5 text-sm text-[#4B5563]">
                  {product.localSubtitle}
                </p>

                <div className="mt-2.5 flex items-center gap-2 text-sm text-[#4B5563]">
                  <span className="inline-flex items-center gap-1 font-semibold tabular-nums text-[#111827]">
                    <Star
                      className="h-4 w-4 fill-[#D97706] text-[#D97706]"
                      aria-hidden="true"
                    />
                    {product.rating.toFixed(1)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {product.reviewCount} local reviews
                  </span>
                </div>
              </div>

              {/* Interactive Weight / Pack Selector */}
              <div className="mt-5">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-sm font-semibold text-[#111827]">
                    Choose pack weight
                  </span>
                  <span className="text-xs text-[#4B5563]">
                    Unit price comparison
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {product.variants.map((variant) => {
                    const isSelected = variant.id === activeVariant.id;
                    const perUnit = Math.round(
                      variant.price / variant.baseUnitQty
                    );
                    const isBestValue =
                      variant.price / variant.baseUnitQty === lowestPerUnit &&
                      product.variants.length > 1;

                    return (
                      <button
                        key={variant.id}
                        type="button"
                        onClick={() => setSelectedVariantId(variant.id)}
                        className={`relative flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                          isSelected
                            ? 'border-[#16A34A] bg-[#F0FDF4] ring-1 ring-[#16A34A]'
                            : 'border-[#E5E7EB] bg-white hover:border-[#BBF7D0]'
                        }`}
                        aria-pressed={isSelected}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="text-sm font-bold tabular-nums text-[#111827]">
                            {variant.label}
                          </span>
                          {isBestValue && (
                            <span className="text-[10px] font-semibold text-[#15803D]">
                              Best value
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex items-baseline gap-1.5">
                          <span className="text-base font-bold tabular-nums text-[#15803D]">
                            {formatRupees(variant.price)}
                          </span>
                          <span className="text-xs tabular-nums text-[#6B7280] line-through">
                            {formatRupees(variant.mrp)}
                          </span>
                        </div>
                        <span className="mt-1 text-[11px] tabular-nums text-[#4B5563]">
                          {formatRupees(perUnit)} / {variant.baseUnitLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Expandable Product Details Accordions */}
              <div className="mt-6 divide-y divide-[#E5E7EB] border-y border-[#E5E7EB]">
                {/* Section 1: Description & Farm Origin */}
                <div>
                  <button
                    type="button"
                    onClick={() => toggleSection('description')}
                    aria-expanded={openSection === 'description'}
                    className="flex w-full items-center justify-between py-3.5 text-left text-sm font-semibold text-[#111827]"
                  >
                    <span>Description &amp; Farm Origin</span>
                    <ChevronDown
                      className={`h-4 w-4 text-[#4B5563] transition-transform duration-150 ${
                        openSection === 'description' ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {openSection === 'description' && (
                    <div className="pb-4 text-sm leading-relaxed text-[#4B5563]">
                      <p>{product.details.description}</p>
                      <p className="mt-2 text-xs text-[#111827]">
                        <span className="font-semibold">Origin:</span>{' '}
                        {product.details.origin}
                      </p>
                    </div>
                  )}
                </div>

                {/* Section 2: Storage & Shelf Life */}
                <div>
                  <button
                    type="button"
                    onClick={() => toggleSection('storage')}
                    aria-expanded={openSection === 'storage'}
                    className="flex w-full items-center justify-between py-3.5 text-left text-sm font-semibold text-[#111827]"
                  >
                    <span>Storage &amp; Shelf Life</span>
                    <ChevronDown
                      className={`h-4 w-4 text-[#4B5563] transition-transform duration-150 ${
                        openSection === 'storage' ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {openSection === 'storage' && (
                    <div className="pb-4 text-sm leading-relaxed text-[#4B5563]">
                      <p>{product.details.storage}</p>
                      <p className="mt-2 text-xs text-[#111827]">
                        <span className="font-semibold">Shelf Life:</span>{' '}
                        {product.details.shelfLife}
                      </p>
                    </div>
                  )}
                </div>

                {/* Section 3: Quality & Nutrition Highlights */}
                <div>
                  <button
                    type="button"
                    onClick={() => toggleSection('nutrition')}
                    aria-expanded={openSection === 'nutrition'}
                    className="flex w-full items-center justify-between py-3.5 text-left text-sm font-semibold text-[#111827]"
                  >
                    <span>Quality &amp; Nutrition Highlights</span>
                    <ChevronDown
                      className={`h-4 w-4 text-[#4B5563] transition-transform duration-150 ${
                        openSection === 'nutrition' ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {openSection === 'nutrition' && (
                    <ul className="space-y-1.5 pb-4 text-sm text-[#4B5563]">
                      {product.details.nutritionHighlights.map((point) => (
                        <li key={point} className="flex items-start gap-2">
                          <span
                            className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#15803D]"
                            aria-hidden="true"
                          />
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Bottom Purchase Bar */}
        <div className="flex items-center gap-3 border-t border-[#E5E7EB] bg-white px-4 py-3.5 sm:px-6">
          <div className="flex h-11 shrink-0 items-center overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#FAFAF9]">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              aria-label="Decrease quantity"
              className="flex h-full w-10 items-center justify-center text-[#111827] transition-colors hover:bg-[#E5E7EB]"
            >
              <Minus className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="w-8 text-center text-sm font-bold tabular-nums text-[#111827]">
              {quantity}
            </span>
            <button
              type="button"
              onClick={() =>
                setQuantity((q) => Math.min(product.stockLeft, q + 1))
              }
              aria-label="Increase quantity"
              className="flex h-full w-10 items-center justify-center text-[#111827] transition-colors hover:bg-[#E5E7EB]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleConfirmAdd}
            className="flex h-11 flex-1 items-center justify-center rounded-xl bg-[#15803D] px-5 text-sm font-semibold tabular-nums text-white transition-colors hover:bg-[#166534] active:scale-[0.99]"
          >
            Add to Cart — {formatRupees(lineTotal)}
          </button>
        </div>
      </div>
    </div>
  );
}
