import { Minus, Plus } from 'lucide-react';
import { Product, Shop } from '../types/store';
import { formatRupees } from '../data/mockStoreData';
import { bulkOffers } from '../data/bulkPrice';
import { ProductVisual } from './ProductVisual';

interface ProductCardProps {
  product: Product;
  shop: Shop;
  selectedVariantId: string;
  onSelectVariant: (productId: string, variantId: string) => void;
  quantityInCart: number;
  onAddToCart: (productId: string, variantId: string) => void;
  onUpdateQuantity: (productId: string, variantId: string, delta: number) => void;
  onOpenQuickView: (product: Product, variantId: string) => void;
}

export function ProductCard({
  product,
  shop,
  selectedVariantId,
  onSelectVariant,
  quantityInCart,
  onAddToCart,
  onUpdateQuantity,
  onOpenQuickView,
}: ProductCardProps) {
  const activeVariant =
    product.variants.find((v) => v.id === selectedVariantId) ??
    product.variants[product.defaultVariantIndex] ??
    product.variants[0];

  const isOutOfStock = activeVariant.stock === 0;
  const [offer] = bulkOffers(activeVariant);

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-xl border border-[#E5E7EB] bg-white transition-all duration-200 hover:-translate-y-0.5 hover:border-[#A7F3D0] hover:shadow-[0_10px_28px_-12px_rgba(20,83,45,0.16)]">
      {/* Top Thumbnail Area */}
      <div className="relative border-b border-[#F3F4F6]">
        <button
          type="button"
          onClick={() => onOpenQuickView(product, activeVariant.id)}
          className="block aspect-[4/3] w-full overflow-hidden bg-[#F5F5F4] text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#16A34A]"
          aria-label={`Quick view ${product.name}`}
        >
          <ProductVisual
            product={product}
            className="transition-transform duration-300 group-hover:scale-[1.03]"
          />
        </button>
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col p-3.5 sm:p-4">
        {/* Shop Name Badge */}
        <div className="flex items-center justify-between gap-2 text-[11px] text-[#6B7280]">
          <span
            className="truncate rounded-full border border-[#BBF7D0] bg-[#ECFDF5] px-2 py-0.5 font-medium text-[#15803D]"
            title={`Sold by ${shop.name}`}
          >
            {shop.name}
          </span>
        </div>

        {/* Title & Category */}
        <button
          type="button"
          onClick={() => onOpenQuickView(product, activeVariant.id)}
          className="mt-1.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16A34A]"
        >
          <h3 className="line-clamp-1 text-[15px] font-semibold leading-snug tracking-tight text-[#111827] transition-colors group-hover:text-[#15803D]">
            {product.name}
          </h3>
          <p className="mt-0.5 line-clamp-1 text-xs text-[#6B7280]">
            {product.category}
          </p>
        </button>

        {/* Compact Segmented Weight Variant Selector */}
        <div
          className="mt-3 flex flex-wrap gap-1 rounded-lg bg-[#F5F5F4] p-1"
          role="group"
          aria-label={`Select pack weight for ${product.name}`}
        >
          {product.variants.map((variant) => {
            const isSelected = variant.id === activeVariant.id;
            return (
              <button
                key={variant.id}
                type="button"
                onClick={() => onSelectVariant(product.id, variant.id)}
                className={`max-w-full flex-1 truncate rounded-md px-1.5 py-1 text-[11px] font-semibold tabular-nums transition-all ${
                  isSelected
                    ? 'bg-white text-[#15803D] shadow-sm ring-1 ring-[#BBF7D0]'
                    : 'text-[#4B5563] hover:text-[#111827]'
                }`}
                aria-pressed={isSelected}
              >
                {variant.label}
              </button>
            );
          })}
        </div>

        {/* Price + Action Control aligned on bottom baseline */}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3.5">
          <div>
            <div className="text-[17px] font-bold leading-none tabular-nums text-[#111827]">
              {formatRupees(activeVariant.price)}
            </div>
            {offer && (
              <div className="mt-1 text-[11px] font-semibold tabular-nums text-[#15803D]">
                {offer.lots}+ at {formatRupees(offer.price)} each
              </div>
            )}
            {!isOutOfStock && (
              <div className="mt-1 whitespace-nowrap text-[11px] tabular-nums text-[#6B7280]">
                {activeVariant.stock} left
              </div>
            )}
          </div>

          {quantityInCart === 0 ? (
            <button
              type="button"
              onClick={() => onAddToCart(product.id, activeVariant.id)}
              disabled={isOutOfStock}
              className="disabled:cursor-not-allowed disabled:bg-[#E5E7EB] disabled:text-[#6B7280] flex h-9 shrink-0 grow items-center justify-center rounded-lg bg-[#15803D] px-3.5 sm:grow-0 text-xs font-semibold text-white transition-colors hover:bg-[#166534] active:scale-[0.98]"
            >
              {isOutOfStock ? 'Out of stock' : 'Add to Cart'}
            </button>
          ) : (
            <div className="flex h-9 shrink-0 items-center overflow-hidden rounded-lg border border-[#16A34A] bg-[#F0FDF4]">
              <button
                type="button"
                onClick={() =>
                  onUpdateQuantity(product.id, activeVariant.id, -1)
                }
                aria-label={`Decrease quantity of ${product.name} ${activeVariant.label}`}
                className="flex h-full w-8 items-center justify-center text-[#15803D] transition-colors hover:bg-[#DCFCE7]"
              >
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <span
                className="w-6 text-center text-xs font-bold tabular-nums text-[#14532D]"
                aria-live="polite"
              >
                {quantityInCart}
              </span>
              <button
                type="button"
                onClick={() =>
                  onUpdateQuantity(product.id, activeVariant.id, 1)
                }
                disabled={quantityInCart >= activeVariant.stock}
                aria-label={`Increase quantity of ${product.name} ${activeVariant.label}`}
                className="disabled:opacity-40 flex h-full w-8 items-center justify-center bg-[#15803D] text-white transition-colors hover:bg-[#166534]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
