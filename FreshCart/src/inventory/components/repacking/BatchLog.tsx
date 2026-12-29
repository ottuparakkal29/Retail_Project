import React from 'react';
import { Barcode, Printer } from 'lucide-react';

import { Repack } from '../../repackApi';
import { formatKg } from '../../utils/format';
import { shortDate } from '../../utils/repack';
import { PLAIN } from '../team/styles';

interface BatchLogProps {
  /** null until it has loaded. */
  repacks: Repack[] | null;
  /** False when none of its packs are in the inventory any more. */
  canPrint: (repack: Repack) => boolean;
  onPrint: (repack: Repack) => void;
}

/** What was packed before, to print its stickers again. */
export const BatchLog: React.FC<BatchLogProps> = ({ repacks, canPrint, onPrint }) => (
  <section
    aria-label="Packed before"
    className="animate-rise-in overflow-hidden rounded-2xl border border-stone-200 bg-white"
  >
    {!repacks || repacks.length === 0 ? (
      <p className="px-6 py-12 text-center text-sm text-stone-600">
        {repacks ? 'Nothing packed yet. Every run you save is listed here.' : 'Loading…'}
      </p>
    ) : (
      <ul className="divide-y divide-stone-100">
        {repacks.map((repack) => (
          <li
            key={repack.id}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-4 sm:px-5"
          >
            <div className="flex min-w-0 flex-1 basis-64 items-start gap-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]">
                <Barcode className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="break-words text-sm font-bold text-stone-900">{repack.loose_name}</p>
                <p className="break-words text-xs tabular-nums text-stone-700">
                  {repack.items.map(({ quantity, label }) => `${quantity} × ${label}`).join(', ')}
                </p>
                <p className="break-words text-xs tabular-nums text-stone-600">
                  Batch {repack.batch_number} · {shortDate(repack.packed_on)}
                  {repack.expires_on && ` → ${shortDate(repack.expires_on)}`} ·{' '}
                  {formatKg(repack.used_kg)} used
                </p>
              </div>
            </div>
            {canPrint(repack) && (
              <button
                type="button"
                aria-label={`Print the stickers of batch ${repack.batch_number} again`}
                onClick={() => onPrint(repack)}
                className={`${PLAIN} !h-9 !text-xs`}
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                Reprint
              </button>
            )}
          </li>
        ))}
      </ul>
    )}
  </section>
);
