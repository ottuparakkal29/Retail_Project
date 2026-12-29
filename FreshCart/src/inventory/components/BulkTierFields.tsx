import React from 'react';
import { Plus, Trash2 } from 'lucide-react';

import { MAX_TIERS, TierDraft, TierUnit } from '../utils/bulkTiers';
import { formatRupees } from '../utils/format';
import { round } from '../utils/gst';

interface BulkTierFieldsProps {
  /** For screen readers, as every item has the same boxes. */
  name: string;
  drafts: TierDraft[];
  unit: TierUnit;
  /** The usual price of one item, GST included. 0 when it has none yet. */
  usual: number;
  disabled?: boolean;
  onChange: (drafts: TierDraft[]) => void;
}

const BOX =
  'h-10 rounded-md border border-slate-300 bg-white px-2.5 text-right text-sm tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/15';

/** Lower prices for shops that buy more, like 5 cartons or more at 3000 each. */
export const BulkTierFields: React.FC<BulkTierFieldsProps> = ({
  name,
  drafts,
  unit,
  usual,
  disabled = false,
  onChange,
}) => {
  const change = (index: number, values: Partial<TierDraft>) =>
    onChange(drafts.map((draft, place) => (place === index ? { ...draft, ...values } : draft)));
  return (
    <div className="space-y-2.5">
      {drafts.map((draft, index) => {
        const saving = round(usual * unit.size - Number(draft.price));
        return (
          <div key={index}>
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                aria-label={`Bulk price ${index + 1} of ${name}: from how many ${unit.name}s`}
                placeholder="5"
                disabled={disabled}
                value={draft.from}
                onChange={(e) =>
                  /^\d{0,7}(\.\d{0,3})?$/.test(e.target.value) &&
                  change(index, { from: e.target.value })
                }
                className={`${BOX} w-16`}
              />
              {unit.name}s or more: ₹
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                aria-label={`Bulk price ${index + 1} of ${name}: price of a ${unit.name}`}
                placeholder="3000"
                disabled={disabled}
                value={draft.price}
                onChange={(e) =>
                  /^\d{0,7}(\.\d{0,2})?$/.test(e.target.value) &&
                  change(index, { price: e.target.value })
                }
                className={`${BOX} w-24`}
              />
              a {unit.name}
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(drafts.filter((_, place) => place !== index))}
                aria-label={`Remove bulk price ${index + 1} of ${name}`}
                className="flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-red-50 hover:text-red-700"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {usual > 0 && Number(draft.price) > 0 && saving > 0 && (
              <p className="mt-1 text-xs tabular-nums text-[#15803D]">
                Usual {formatRupees(round(usual * unit.size))}, so they save {formatRupees(saving)}{' '}
                on each {unit.name}
                {unit.size > 1 &&
                  `. One ${unit.name === 'sack' ? 'kg' : 'pack'} costs them ${formatRupees(round(Number(draft.price) / unit.size))}`}
                .
              </p>
            )}
          </div>
        );
      })}
      {drafts.length < MAX_TIERS && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange([...drafts, { from: '', price: '' }])}
          className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-slate-300 px-3 py-2 text-xs font-medium text-[#15803D] transition-colors hover:border-[#15803D] hover:bg-[#F0FDF4]"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {drafts.length === 0 ? 'Add a bulk price' : 'Add another'}
        </button>
      )}
    </div>
  );
};
