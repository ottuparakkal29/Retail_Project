import React from 'react';

import { formatRupees } from '../../utils/format';
import { marginOf, profitOn } from '../../utils/profit';
import { LineAmounts } from '../../utils/purchase';

interface PriceStripProps {
  amounts: LineAmounts;
  /** The amounts are for one of these many packs, when it goes into stock as a carton. */
  packsInOne: number;
  /** Packs in the bought carton, or kg in the sack. 1 when it was bought one by one. */
  inside: number;
  isLoose: boolean;
  /** The shop's price for what goes into stock as one. 0 when it has none yet. */
  selling: number;
  gstRate: number | null | undefined;
  /** Uses the suggested price. Missing when the price is not typed here. */
  onSuggest?: (price: string) => void;
}

/** What one pack really costs after the discount, and what the shop earns on it. GST included. */
export const PriceStrip: React.FC<PriceStripProps> = ({
  amounts,
  packsInOne,
  inside,
  isLoose,
  selling,
  gstRate,
  onSuggest,
}) => {
  const cost = amounts.cost / packsInOne;
  const usual = amounts.usualCost / packsInOne;
  const price = selling / packsInOne;
  const earned = price > 0 ? profitOn(price, cost, gstRate) : null;
  const isLoss = !!earned && earned.profit <= 0;
  const unit = isLoose ? 'kg' : 'pack';
  // Whole rupees, for what goes into stock as one.
  const suggested = Math.ceil(amounts.cost * 1.15);
  return (
    <div className="rounded-lg bg-[#F0FDF4] px-3 py-2 text-xs leading-relaxed tabular-nums text-slate-700">
      <p>
        <span className="font-semibold text-slate-900">
          {isLoose ? 'Per kg' : 'Per packet'}
          {inside > 1 && ` (${inside} inside)`}:
        </span>{' '}
        {amounts.saved > 0 && (
          <>
            Standard {formatRupees(usual)} <span aria-label="then">→</span>{' '}
            <span className="font-medium text-[#15803D]">
              Discount -{formatRupees(usual - cost)}
            </span>{' '}
            <span aria-label="then">→</span>{' '}
          </>
        )}
        <strong className="font-semibold text-slate-900">
          Actual cost {formatRupees(cost)} / {unit}
        </strong>{' '}
        with GST
      </p>
      {earned ? (
        <p className={isLoss ? 'font-medium text-red-700' : ''}>
          You sell at {formatRupees(price)}:{' '}
          <span className="font-semibold">
            {isLoss
              ? earned.profit < 0
                ? `you lose ${formatRupees(-earned.profit)}`
                : 'no profit'
              : `you earn ${formatRupees(earned.profit)} a ${unit} (${(marginOf(earned) ?? 0).toFixed(0)}%)`}
          </span>
        </p>
      ) : isLoose ? (
        <p>Set the selling price in Repacking.</p>
      ) : onSuggest ? (
        <p>
          Suggested selling price {formatRupees(suggested)}
          {packsInOne > 1 && ` a carton, ${formatRupees(suggested / packsInOne)} a pack`} (cost +
          15%).{' '}
          <button
            type="button"
            onClick={() => onSuggest(String(suggested))}
            className="font-semibold text-[#15803D] underline underline-offset-2"
          >
            Use it
          </button>
        </p>
      ) : (
        <p>It has no selling price yet.</p>
      )}
    </div>
  );
};
