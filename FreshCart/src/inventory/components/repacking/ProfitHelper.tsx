import React, { useState } from 'react';
import { Calculator, Trophy } from 'lucide-react';

import { Product, ProductVariant } from '../../types/inventory';
import { formatKg, formatRupees } from '../../utils/format';
import { round } from '../../utils/gst';
import { packKg } from '../../utils/repack';
import { sellingOf } from '../../utils/sellingWays';
import { CARD, count, GREEN, INPUT, LABEL, PLAIN } from '../team/styles';
import { PackSizeStart } from './PackDialog';

interface ProfitHelperProps {
  loose: ProductVariant;
  looseProduct: Product;
  packs: { variant: ProductVariant; product: Product }[];
  /** The GST rate of packed goods, for sizes the shop does not make yet. */
  packedRate: number;
  saving: boolean;
  /** Both resolve to an error message, or an empty text when saved. */
  onPack: (variantId: string, packs: number, price: number) => Promise<string>;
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

const LOOSE = 'loose';
/** Shown even before the shop makes them. */
const USUAL = [
  { label: '1 kg', kg: 1 },
  { label: '500 g', kg: 0.5 },
];
const MONEY = /^\d{0,6}(\.\d{0,2})?$/;

/** Compares selling loose goods as they are with selling them in packs. The way that is chosen saves its price. */
export const ProfitHelper: React.FC<ProfitHelperProps> = ({
  loose,
  looseProduct,
  packs,
  packedRate,
  saving,
  onPack,
  onSellLoose,
  onAddPacks,
}) => {
  const [kgText, setKgText] = useState(() => String(loose.stock_quantity || 100));
  const [costText, setCostText] = useState(() => String(loose.cost_rupees ?? ''));
  // As typed, by the way's key. A price that was not typed is the item's own.
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [extras, setExtras] = useState<Record<string, string>>({});
  /** What went wrong, and at which way of selling. */
  const [problem, setProblem] = useState({ key: '', text: '' });

  const save = async (key: string, work: () => Promise<string>) => {
    setProblem({ key, text: '' });
    const text = await work();
    setProblem({ key, text });
    // From now on it shows the saved price.
    if (!text) setPrices(({ [key]: _saved, ...others }) => others);
  };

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
    { key: LOOSE, label: 'Sell loose', kg: 1, gstRate: looseRate, price: loose.price_rupees },
    ...USUAL.filter((size) => !own.some((way) => way.kg === size.kg)).map((size) => ({
      ...size,
      key: size.label,
      gstRate: packedRate,
      price: null,
    })),
    ...own,
  ].sort((a, b) => Number(b.key === LOOSE) - Number(a.key === LOOSE) || b.kg - a.kg);

  const rows = ways.map((way) => {
    const priceText = prices[way.key] ?? (way.price ? String(way.price) : '');
    const result = sellingOf({
      kg,
      costPerKg,
      costRate: looseRate,
      packKg: way.key === LOOSE ? null : way.kg,
      price: Number(priceText),
      rate: way.gstRate,
      packing: Number(extras[way.key] ?? 0),
    });
    return { way, priceText, result, isPriced: Number(priceText) > 0 };
  });
  const isReady = kg > 0 && costPerKg > 0;
  const priced = isReady ? rows.filter(({ isPriced }) => isPriced) : [];
  const most = Math.max(...priced.map(({ result }) => result.profit));
  const best = priced.length > 1 && most > 0 && priced.find(({ result }) => result.profit === most);

  return (
    <section aria-label="What earns more" className={`${CARD} p-4 sm:p-6`}>
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F0FDF4] text-[#15803D]">
          <Calculator className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="text-lg font-bold tracking-tight text-slate-900">What earns more?</h2>
          <p className="text-sm text-slate-600">
            Type a price to see your profit. The button under it saves that price and packs.
          </p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:max-w-md">
        <label className={LABEL}>
          How many kg
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={kgText}
            onFocus={(e) => e.target.select()}
            onChange={(e) =>
              /^\d{0,5}(\.\d{0,3})?$/.test(e.target.value) && setKgText(e.target.value)
            }
            className={`${INPUT} font-normal tabular-nums`}
          />
        </label>
        <label className={LABEL}>
          You paid for 1 kg
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="₹ with GST"
            value={costText}
            onFocus={(e) => e.target.select()}
            onChange={(e) => MONEY.test(e.target.value) && setCostText(e.target.value)}
            className={`${INPUT} font-normal tabular-nums`}
          />
        </label>
      </div>
      <p className="mt-3 text-sm tabular-nums text-slate-700">
        {isReady
          ? `${formatKg(kg)} cost you ${formatRupees(round(kg * costPerKg))}.`
          : 'Fill in both boxes to see your profit.'}
      </p>

      <ul className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {rows.map(({ way, priceText, result, isPriced }) => {
          const isLoose = way.key === LOOSE;
          const isBest = !!best && best.way.key === way.key;
          const isLoss = result.profit < 0;
          return (
            <li
              key={way.key}
              aria-label={way.label}
              className={`flex flex-col rounded-2xl border p-4 transition-colors ${
                isBest ? 'border-[#15803D] bg-[#F0FDF4]' : 'border-slate-200'
              }`}
            >
              <div className="flex min-h-6 items-center justify-between gap-2">
                <h3 className="min-w-0 break-words text-[15px] font-semibold text-slate-900">
                  {isLoose ? way.label : `Pack in ${way.label.replace(/ pack$/i, '')}`}
                </h3>
                {isBest && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#15803D] px-2.5 py-1 text-xs font-semibold text-white">
                    <Trophy className="h-3 w-3" aria-hidden="true" />
                    Best
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-sm tabular-nums text-slate-700">
                {isLoose ? `You sell ${formatKg(kg)}` : `You get ${count(result.packs, 'pack')}`}
                {result.leftKg > 0 && `, ${formatKg(result.leftKg)} left over`}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <label className="text-xs font-medium text-slate-700">
                  {isLoose ? 'Price of 1 kg' : 'Price of 1 pack'}
                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="₹ price"
                    value={priceText}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) =>
                      MONEY.test(e.target.value) &&
                      setPrices({ ...prices, [way.key]: e.target.value })
                    }
                    className={`${INPUT} !mt-1 !h-10 !bg-white font-normal tabular-nums`}
                  />
                </label>
                {!isLoose && (
                  <label className="text-xs font-medium text-slate-700">
                    Pouch + work
                    <input
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="₹ 0"
                      value={extras[way.key] ?? ''}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) =>
                        MONEY.test(e.target.value) &&
                        setExtras({ ...extras, [way.key]: e.target.value })
                      }
                      className={`${INPUT} !mt-1 !h-10 !bg-white font-normal tabular-nums`}
                    />
                  </label>
                )}
              </div>
              {isReady && (
                <>
                  <dl className="mt-3 space-y-1 text-[13px] tabular-nums text-slate-600">
                    {[
                      ['Customers pay you', result.sales],
                      ['Goods cost you', -result.goods],
                      ...(result.packing > 0 ? [['Pouches and work', -result.packing]] : []),
                      ...(result.gst !== 0 ? [[`GST to pay (${way.gstRate}%)`, -result.gst]] : []),
                    ].map(([label, amount]) => (
                      <div key={label} className="flex justify-between gap-3">
                        <dt>{label}</dt>
                        <dd className="whitespace-nowrap font-medium text-slate-900">
                          {isPriced ? formatRupees(round(Number(amount))) : '–'}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <p
                    className={`mt-2.5 flex items-baseline justify-between gap-3 border-t border-slate-200 pt-2.5 text-sm font-semibold ${
                      isPriced && isLoss ? 'text-red-700' : 'text-[#15803D]'
                    }`}
                  >
                    {isPriced ? (isLoss ? 'You lose' : 'You earn') : 'Type a price'}
                    <span className="text-xl font-bold tabular-nums">
                      {isPriced ? formatRupees(round(Math.abs(result.profit))) : '–'}
                    </span>
                  </p>
                  <p className="mt-1 text-xs tabular-nums text-slate-600">
                    {isPriced && `${formatRupees(round(result.profit / kg))} for each kg. `}
                    Below {formatRupees(result.noLossPrice)} {isLoose ? 'a kg' : 'a pack'} you lose
                    money.
                  </p>
                </>
              )}
              <div className="mt-auto pt-3">
                {isLoose ? (
                  <button
                    type="button"
                    disabled={saving || !isPriced || Number(priceText) === loose.price_rupees}
                    onClick={() => void save(way.key, () => onSellLoose(round(Number(priceText))))}
                    className={`${isBest ? GREEN : PLAIN} !h-10 w-full`}
                  >
                    {isPriced && Number(priceText) === loose.price_rupees
                      ? 'This is your price now'
                      : 'Sell loose at this price'}
                  </button>
                ) : way.variant ? (
                  <button
                    type="button"
                    disabled={
                      saving || !isPriced || !(result.packs > 0) || kg > loose.stock_quantity
                    }
                    onClick={() =>
                      void save(way.key, () =>
                        onPack(way.variant!.id, result.packs, round(Number(priceText)))
                      )
                    }
                    className={`${isBest ? GREEN : PLAIN} !h-10 w-full`}
                  >
                    {saving ? 'Saving…' : `Pack ${count(result.packs, 'pack')}`}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => onAddPacks({ label: way.label, price: priceText })}
                    className={`${PLAIN} !h-10 w-full`}
                  >
                    Add this size
                  </button>
                )}
                {way.variant && kg > loose.stock_quantity && (
                  <p className="mt-1.5 text-center text-xs tabular-nums text-slate-600">
                    Only {formatKg(loose.stock_quantity)} is in stock.
                  </p>
                )}
                {problem.key === way.key && problem.text && (
                  <p role="alert" className="mt-1.5 text-sm font-medium text-red-700">
                    {problem.text}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
