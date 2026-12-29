import React, { useRef, useState } from 'react';
import { BadgePercent } from 'lucide-react';

import { errorMessage, setBulkTiers } from '../api';
import { ProductVariant } from '../types/inventory';
import { savedTiers, tierDrafts, tierProblem, tierUnit } from '../utils/bulkTiers';
import { formatRupees } from '../utils/format';
import { round } from '../utils/gst';
import { BulkTierFields } from './BulkTierFields';
import { DialogButtons } from './repacking/LooseDialog';
import { Dialog } from './team/Dialog';
import { useClosing } from './team/useClosing';

interface BulkPriceDialogProps {
  productName: string;
  variant: ProductVariant;
  onClose: () => void;
  onSaved: (variant: ProductVariant) => void;
}

/** Changes what an item costs when much of it is bought online. */
export const BulkPriceDialog: React.FC<BulkPriceDialogProps> = ({
  productName,
  variant,
  onClose,
  onSaved,
}) => {
  const { leaving, close } = useClosing(onClose);
  // Stays the same while the dialog is open, as the typed numbers count in it.
  const [unit] = useState(() => tierUnit(variant));
  const [drafts, setDrafts] = useState(() => {
    const saved = tierDrafts(variant.bulk_tiers, unit);
    return saved.length > 0 ? saved : [{ from: '', price: '' }];
  });
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const savingRef = useRef(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    const typed = drafts.filter(({ from, price }) => from || price);
    const found = tierProblem(typed, unit, variant.price_rupees);
    if (found) return setProblem(found);
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    try {
      onSaved(await setBulkTiers(variant.id, savedTiers(typed, unit)));
      close();
    } catch (error) {
      setProblem(errorMessage(error));
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Dialog
      title="Bulk price"
      detail={`${productName}, ${variant.label}`}
      Icon={BadgePercent}
      leaving={leaving}
      onClose={saving ? () => {} : close}
    >
      <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <p className="text-sm text-slate-700">
          Your usual price is{' '}
          <strong className="font-semibold tabular-nums text-slate-900">
            {formatRupees(round(variant.price_rupees * unit.size))} a {unit.name}
          </strong>
          {unit.size > 1 && ` of ${unit.size}`}. Give a lower price to those who order more online.
          All prices here are with GST.
        </p>
        <BulkTierFields
          name={`${productName} ${variant.label}`}
          drafts={drafts}
          unit={unit}
          usual={variant.price_rupees}
          disabled={saving}
          onChange={(next) => {
            setDrafts(next);
            setProblem('');
          }}
        />
        <DialogButtons problem={problem} saving={saving} label="Save Bulk Price" onCancel={close} />
      </form>
    </Dialog>
  );
};
