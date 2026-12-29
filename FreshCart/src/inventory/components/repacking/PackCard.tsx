import React from 'react';
import { Minus, Plus, Unlink } from 'lucide-react';

import { ProductVariant } from '../../types/inventory';
import { formatKg, formatRupees } from '../../utils/format';

interface PackCardProps {
  variant: ProductVariant;
  productName: string;
  dot: string;
  /** As typed. */
  countText: string;
  priceText: string;
  packingText: string;
  kg: number;
  /** The most that fits in what the other packs leave. */
  most: number;
  /** On one pack; null when it cannot be known yet. */
  profit: number | null;
  /** Its label is the one shown beside. */
  isShown: boolean;
  disabled: boolean;
  onShow: () => void;
  onCount: (text: string) => void;
  onPrice: (text: string) => void;
  onPacking: (text: string) => void;
  onSavePrice: () => void;
  onUnlink: () => void;
}

export const MONEY = /^\d{0,6}(\.\d{0,2})?$/;
const BOX =
  'h-9 rounded-lg border border-stone-300 bg-stone-50 font-mono text-sm font-semibold tabular-nums text-stone-900 focus:border-[#15803D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#15803D]/15';

/** One pack size: how many to make, and what it is sold for. */
export const PackCard: React.FC<PackCardProps> = ({
  variant,
  productName,
  dot,
  countText,
  priceText,
  packingText,
  kg,
  most,
  profit,
  isShown,
  disabled,
  onShow,
  onCount,
  onPrice,
  onPacking,
  onSavePrice,
  onUnlink,
}) => {
  const count = Number(countText);
  const name = `${productName}, ${variant.label}`;
  const isNewPrice = Number(priceText) > 0 && Number(priceText) !== variant.price_rupees;
  return (
    <li
      aria-label={name}
      onClick={onShow}
      onFocusCapture={onShow}
      className={`rounded-2xl border bg-white p-4 transition-colors sm:p-5 ${
        isShown
          ? 'border-[#15803D] ring-1 ring-[#15803D]/20'
          : 'border-stone-200 hover:border-[#86EFAC]'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-52">
          <div className="flex items-center gap-2">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} aria-hidden="true" />
            <h3 className="min-w-0 break-words text-base font-extrabold text-stone-900">
              {variant.label}
            </h3>
            <span className="shrink-0 text-xs tabular-nums text-stone-600">
              {variant.stock_quantity} ready
            </span>
            <button
              type="button"
              disabled={disabled}
              onClick={onUnlink}
              aria-label={`Stop packing ${name}`}
              title="Not packed from this any more"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900"
            >
              <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <p className="mt-1.5 text-xs tabular-nums text-stone-600">
            {profit === null ? (
              'Profit shows when the price and what you paid are known'
            ) : (
              <>
                You {profit < 0 ? 'lose' : 'earn'}{' '}
                <strong className={profit < 0 ? 'text-red-700' : 'text-[#15803D]'}>
                  {formatRupees(Math.abs(profit))}
                </strong>{' '}
                on each pack
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={disabled || most === 0}
            onClick={() => onCount(String(most))}
            aria-label={`Make as many ${name} as possible`}
            className="h-10 rounded-lg border border-stone-200 bg-stone-50 px-2.5 text-xs font-bold text-stone-700 transition-colors hover:border-[#86EFAC] hover:text-[#15803D] disabled:opacity-50"
          >
            Max
          </button>
          <div className="inline-flex h-10 items-center rounded-xl border border-stone-300 bg-white focus-within:border-[#15803D]">
            <button
              type="button"
              disabled={disabled || count === 0}
              onClick={() => onCount(String(count - 1))}
              aria-label={`One ${name} less`}
              className="flex h-full w-9 items-center justify-center rounded-l-xl text-stone-700 hover:bg-stone-100 disabled:opacity-40"
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              aria-label={`Packs made of ${name}`}
              disabled={disabled}
              value={countText}
              onFocus={(e) => e.target.select()}
              onChange={(e) => /^\d{0,5}$/.test(e.target.value) && onCount(e.target.value)}
              className="h-full w-14 border-x border-stone-100 text-center font-mono text-sm font-bold tabular-nums text-stone-900 focus:bg-[#F0FDF4] focus:outline-none"
            />
            <button
              type="button"
              disabled={disabled || count >= 99999}
              onClick={() => onCount(String(count + 1))}
              aria-label={`One ${name} more`}
              className="flex h-full w-9 items-center justify-center rounded-r-xl text-[#15803D] hover:bg-[#F0FDF4] disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-stone-600">
        <label className="flex items-center gap-1.5">
          MRP ₹
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            aria-label={`MRP of ${name}`}
            disabled={disabled}
            value={priceText}
            onFocus={(e) => e.target.select()}
            onChange={(e) => MONEY.test(e.target.value) && onPrice(e.target.value)}
            className={`${BOX} w-20 px-2`}
          />
        </label>
        <label className="flex items-center gap-1.5">
          Packing cost ₹
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            aria-label={`Packing cost of one ${name}`}
            title="The empty pouch, sticker and work for one pack"
            disabled={disabled}
            value={packingText}
            onFocus={(e) => e.target.select()}
            onChange={(e) => MONEY.test(e.target.value) && onPacking(e.target.value)}
            className={`${BOX} w-16 px-2`}
          />
        </label>
        {/* Keeps its place where there is room, so nothing moves while a price is typed. */}
        <button
          type="button"
          disabled={disabled}
          onClick={onSavePrice}
          className={`h-9 rounded-lg px-2.5 text-xs font-semibold text-[#15803D] transition-colors hover:bg-[#F0FDF4] ${
            isNewPrice ? '' : 'hidden sm:invisible sm:block'
          }`}
        >
          Save price now
        </button>
      </div>

      <div className="mt-3 flex items-center gap-3">
        <input
          type="range"
          min={0}
          max={Math.max(most, count, 1)}
          value={count}
          disabled={disabled || (most === 0 && count === 0)}
          aria-label={`Slide to choose packs of ${name}`}
          onChange={(e) => onCount(e.target.value)}
          className="h-5 min-w-0 flex-1 cursor-pointer accent-[#15803D] disabled:cursor-default"
        />
        <span className="shrink-0 text-xs tabular-nums text-stone-600">
          {count} of {most} · {formatKg(kg)}
        </span>
      </div>
    </li>
  );
};
