import React from 'react';

import { formatAmount } from '../../utils/bill';
import { round } from '../../utils/gst';

/** What was counted, next to what should have been there. */
export const CashResult: React.FC<{ expected: number | null; counted: number }> = ({
  expected,
  counted,
}) => {
  const gap = round(counted - (expected ?? counted));
  return (
    <span
      className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
        gap === 0
          ? 'bg-emerald-50 text-[#15803D]'
          : gap < 0
            ? 'bg-red-50 text-red-700'
            : 'bg-amber-100 text-amber-900'
      }`}
    >
      {gap === 0
        ? 'Matches'
        : gap < 0
          ? `₹${formatAmount(-gap)} short`
          : `₹${formatAmount(gap)} extra`}
    </span>
  );
};
