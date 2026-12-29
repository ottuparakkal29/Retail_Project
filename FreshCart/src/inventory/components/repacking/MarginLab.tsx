import React, { useState } from 'react';
import { ArrowUpRight, Sparkles } from 'lucide-react';

import { Product, ProductVariant } from '../../types/inventory';
import { formatKg, formatRupees } from '../../utils/format';
import { round } from '../../utils/gst';
import { packKg } from '../../utils/repack';
import { sellingOf } from '../../utils/sellingWays';
import { count, GREEN, INPUT, PLAIN } from '../team/styles';
import { MONEY } from './PackCard';
import { PackSizeStart } from './PackDialog';

export interface MarginLabProps {
  loose: ProductVariant;
  looseProduct: Product;
  packs: { variant: ProductVariant; product: Product }[];
  /** The GST rate of packed goods, for sizes the shop does not make yet. */
  packedRate: number;
  saving: boolean;
  /** As typed, by the way's key. */
  prices: Record<string, string>;
  packing: Record<string, string>;
  onPrice: (key: string, text: string) => void;
  onPacking: (key: string, text: string) => void;
  /** Fills in the packing page; nothing is saved yet. */
  onUsePack: (variant: ProductVariant, packs: number) => void;
  /** Resolves to an error message, or an empty text when saved. */
  onSellLoose: (price: number) => Promise<string>;
  onAddPacks: (start: PackSizeStart) => void;
}

interface Way {
  key: string;
  label: string;
  /** What one holds. */
  kg: number;
  gstRate: number;
  price: number | null;
  /** Missing for a size the shop does not make yet, and for loose. */
  variant?: ProductVariant;
}

/** Shown even before the shop makes them. */
const USUAL = [
  { label: '1 kg', kg: 1 },
  { label: '500 g', kg: 0.5 },
];
const COLUMNS =
  '@lg:grid @lg:grid-cols-[minmax(0,1fr)_4.5rem_4rem_4.5rem_4.5rem_6rem] @lg:items-center @lg:gap-2';
const BOX = `${INPUT} !mt-1 !h-9 !rounded-lg !bg-white !px-2 tabular-nums @lg:!mt-0`;

/** Compares selling loose goods as they are with selling them in packs. */
export const MarginLab: React.FC<MarginLabProps> = ({
  loose,
  looseProduct,
  packs,
  packedRate,
  saving,
  prices,
  packing,
  onPrice,
  onPacking,
  onUsePack,
  onSellLoose,
  onAddPacks,
}) => {
  // null until typed: then the item's own.
  const [typedKg, setTypedKg] = useState<string | null>(null);
  const [typedCost, setTypedCost] = useState<string | null>(null);
  const [problem, setProblem] = useState('');

  const kgText = typedKg ?? String(loose.stock_quantity || 100);
  const costText = typedCost ?? String(loose.cost_rupees ?? '');
  const kg = Number(kgText);
  const costPerKg = Number(costText);
  const looseRate = looseProduct.gst_rate ?? 0;
  const own = packs.map(({ variant, product }): Way => ({
    key: variant.id,
    label: variant.label,
    kg: packKg(variant) ?? 1,
    gstRate: product.gst_rate ?? 0,
    price: variant.price_rupees,
    variant,
  }));
  const ways: Way[] = [
    { key: loose.id, label: 'Sell loose', kg: 1, gstRate: looseRate, price: loose.price_rupees },
    ...[
      ...own,
      ...USUAL.filter((size) => !own.some((way) => way.kg === size.kg)).map((size) => ({
        ...size,
        key: size.label,
        gstRate: packedRate,
        price: null,
      })),
    ].sort((a, b) => b.kg - a.kg),
  ];

  const isReady = kg > 0 && costPerKg > 0;
  const rows = ways.map((way) => {
    const isLoose = way.key === loose.id;
    const priceText = prices[way.key] ?? (way.price ? String(way.price) : '');
    const result = sellingOf({
      kg,
      costPerKg,
      costRate: looseRate,
      packKg: isLoose ? null : way.kg,
      price: Number(priceText),
      rate: way.gstRate,
      packing: Number(packing[way.key] ?? 0),
    });
    return {
      way,
      isLoose,
      title: isLoose ? way.label : `Pack in ${way.label.replace(/ pack$/i, '')}`,
      priceText,
      result,
      isPriced: isReady && Number(priceText) > 0,
    };
  });
  const priced = rows.filter(({ isPriced }) => isPriced);
  const most = Math.max(...priced.map(({ result }) => result.profit), 0);
  const best =
    priced.length > 1 && most > 0 ? priced.find(({ result }) => result.profit === most) : undefined;

  return (
    <section
      aria-label="What earns more"
      className="animate-rise-in rounded-2xl border border-stone-200 bg-white p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-end gap-3">
        <label className="block text-xs font-semibold text-stone-700">
          How many kg
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={kgText}
            onFocus={(e) => e.target.select()}
            onChange={(e) =>
              /^\d{0,5}(\.\d{0,3})?$/.test(e.target.value) && setTypedKg(e.target.value)
            }
            className={`${INPUT} block !w-32 tabular-nums`}
          />
        </label>
        <label className="block text-xs font-semibold text-stone-700">
          You paid for 1 kg (₹)
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="With GST"
            value={costText}
            onFocus={(e) => e.target.select()}
            onChange={(e) => MONEY.test(e.target.value) && setTypedCost(e.target.value)}
            className={`${INPUT} block !w-36 tabular-nums`}
          />
        </label>
        <p className="min-h-11 flex-1 basis-40 content-center text-sm tabular-nums text-stone-700">
          {isReady
            ? `${formatKg(kg)} cost you ${formatRupees(round(kg * costPerKg))}.`
            : 'Fill in both boxes to see your profit.'}
        </p>
      </div>

      <ul
        aria-label="Profit of each way"
        className="mt-5 space-y-3.5 border-t border-stone-100 pt-5"
      >
        {rows.map(({ way, title, result, isPriced }) => {
          const isBest = best?.way.key === way.key;
          const isLoss = isPriced && result.profit < 0;
          return (
            <li key={way.key}>
              <div className="mb-1 flex min-h-6 items-center justify-between gap-3 text-sm">
                <span className="flex min-w-0 flex-wrap items-center gap-2 font-semibold text-stone-900">
                  {title}
                  {isBest && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#15803D] px-2 py-0.5 text-[11px] font-bold text-white">
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      Highest profit
                    </span>
                  )}
                </span>
                <span
                  className={`shrink-0 font-display font-extrabold tabular-nums ${
                    isLoss ? 'text-red-700' : isBest ? 'text-[#15803D]' : 'text-stone-900'
                  }`}
                >
                  {isPriced ? formatRupees(result.profit) : 'No price'}
                </span>
              </div>
              <div className="h-3 overflow-hidden rounded-full bg-stone-100" aria-hidden="true">
                <div
                  className={`h-full rounded-full transition-[width,background-color] duration-300 ${
                    isBest ? 'bg-[#15803D]' : 'bg-[#86EFAC]'
                  }`}
                  style={{
                    width: `${isPriced && result.profit > 0 ? Math.max((result.profit / most) * 100, 3) : 0}%`,
                  }}
                />
              </div>
            </li>
          );
        })}
      </ul>

      <div className="@container mt-6 overflow-hidden rounded-2xl border border-stone-200 text-sm">
        <div
          aria-hidden="true"
          className={`hidden bg-stone-50 px-4 py-2.5 text-xs font-semibold text-stone-600 ${COLUMNS}`}
        >
          <span>Way to sell</span>
          <span>Price (₹)</span>
          <span>Packing (₹)</span>
          <span className="text-right">GST to pay</span>
          <span className="text-right">Profit a kg</span>
          <span />
        </div>
        <ul className="divide-y divide-stone-100">
          {rows.map(({ way, isLoose, title, priceText, result, isPriced }) => {
            const isBest = best?.way.key === way.key;
            return (
              <li
                key={way.key}
                aria-label={title}
                className={`grid grid-cols-2 gap-3 px-4 py-3.5 transition-colors ${COLUMNS} ${
                  isBest ? 'bg-[#F0FDF4]' : ''
                }`}
              >
                <div className="col-span-2 min-w-0 @lg:col-span-1">
                  <p className="break-words font-semibold text-stone-900">{title}</p>
                  <p className="text-xs tabular-nums text-stone-600">
                    {isLoose ? formatKg(kg) : count(result.packs, 'pack')}
                    {result.leftKg > 0 && `, ${formatKg(result.leftKg)} left over`}
                    {isReady && result.noLossPrice > 0 && (
                      <span className="block">
                        Below {formatRupees(result.noLossPrice)} you lose money
                      </span>
                    )}
                  </p>
                </div>
                <label className="block self-end text-xs @lg:self-auto text-stone-600">
                  <span className="@lg:sr-only">
                    {isLoose ? 'Price of 1 kg' : 'Price of 1 pack'}
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="₹"
                    value={priceText}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      if (!MONEY.test(e.target.value)) return;
                      onPrice(way.key, e.target.value);
                      setProblem('');
                    }}
                    className={BOX}
                  />
                </label>
                {isLoose ? (
                  <span aria-hidden="true" />
                ) : (
                  <label className="block self-end text-xs @lg:self-auto text-stone-600">
                    <span className="@lg:sr-only">Packing cost of 1 pack</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0"
                      value={packing[way.key] ?? ''}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) =>
                        MONEY.test(e.target.value) && onPacking(way.key, e.target.value)
                      }
                      className={BOX}
                    />
                  </label>
                )}
                <p className="tabular-nums text-stone-700 @lg:text-right">
                  <span className="block text-xs text-stone-600 @lg:hidden">GST to pay</span>
                  {isPriced ? formatRupees(result.gst) : '–'}
                  <span className="block text-xs text-stone-600">at {way.gstRate}%</span>
                </p>
                <p
                  className={`font-semibold tabular-nums @lg:text-right ${
                    isPriced && result.profit < 0 ? 'text-red-700' : 'text-[#15803D]'
                  }`}
                >
                  <span className="block text-xs font-normal text-stone-600 @lg:hidden">
                    Profit a kg
                  </span>
                  {isPriced ? formatRupees(round(result.profit / kg)) : '–'}
                </p>
                <div className="col-span-2 @lg:col-span-1">
                  {isLoose ? (
                    <button
                      type="button"
                      disabled={
                        saving ||
                        !(Number(priceText) > 0) ||
                        Number(priceText) === loose.price_rupees
                      }
                      onClick={async () => {
                        setProblem('');
                        setProblem(await onSellLoose(round(Number(priceText))));
                      }}
                      className={`${isBest ? GREEN : PLAIN} !h-9 w-full !px-2 !text-xs`}
                    >
                      {Number(priceText) > 0 && Number(priceText) === loose.price_rupees
                        ? 'Price now'
                        : 'Save price'}
                    </button>
                  ) : way.variant ? (
                    <button
                      type="button"
                      disabled={saving || !(Number(priceText) > 0) || !(result.packs > 0)}
                      onClick={() => onUsePack(way.variant!, result.packs)}
                      className={`${isBest ? GREEN : PLAIN} !h-9 w-full !px-2 !text-xs`}
                    >
                      Use this
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => onAddPacks({ label: way.label, price: priceText })}
                      className={`${PLAIN} !h-9 w-full !px-2 !text-xs`}
                    >
                      Add this size
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      {problem && (
        <p role="alert" className="mt-3 text-sm font-medium text-red-700">
          {problem}
        </p>
      )}
    </section>
  );
};
