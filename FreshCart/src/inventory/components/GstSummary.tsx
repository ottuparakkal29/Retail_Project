import React from 'react';

import { formatRupees } from '../utils/format';
import { billGst } from '../utils/gst';

interface GstSummaryProps {
  items: { amount: number; rate: number | null | undefined }[];
}

/** List rows with the GST inside a bill, by rate. Empty for bills that did not record it. */
export const GstSummary: React.FC<GstSummaryProps> = ({ items }) => {
  const { lines, missing } = billGst(items);
  if (lines.length === 0) return null;
  return (
    <>
      <li className="border-t border-slate-200 pt-2 font-semibold">GST included in the total</li>
      {lines.map((line) => (
        <li key={line.rate} className="flex flex-wrap justify-between gap-x-3 tabular-nums">
          <span>
            {line.rate}% on {formatRupees(line.taxable)}
          </span>
          <span>
            {line.rate === 0
              ? 'No GST'
              : `CGST ${formatRupees(line.cgst)} + SGST ${formatRupees(line.sgst)}`}
          </span>
        </li>
      ))}
      {missing > 0 && (
        <li>
          {missing} {missing === 1 ? 'item' : 'items'} had no GST rate set.
        </li>
      )}
    </>
  );
};
