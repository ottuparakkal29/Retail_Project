import React, { useRef, useState } from 'react';
import { Scale } from 'lucide-react';

import { adjustStock, errorMessage, setCost, StockChange } from '../../api';
import { Product, ProductVariant } from '../../types/inventory';
import { formatKg } from '../../utils/format';
import { Dialog } from '../team/Dialog';
import { INPUT, LABEL } from '../team/styles';
import { useClosing } from '../team/useClosing';
import { DialogButtons } from './LooseDialog';
import { MONEY } from './PackCard';

interface RestockDialogProps {
  loose: ProductVariant;
  looseProduct: Product;
  onStockChanged: (changes: StockChange[]) => void;
  onRefresh: () => Promise<unknown>;
  onClose: () => void;
  onSaved: (kg: number) => void;
}

/** Adds kg to a loose item, without a supplier's bill. */
export const RestockDialog: React.FC<RestockDialogProps> = ({
  loose,
  looseProduct,
  onStockChanged,
  onRefresh,
  onClose,
  onSaved,
}) => {
  const { leaving, close } = useClosing(onClose);
  const [kg, setKg] = useState('');
  const [cost, setCostText] = useState(() => String(loose.cost_rupees ?? ''));
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  // The kg are in stock already and only the price is left, so trying again adds nothing twice.
  const [isAdded, setIsAdded] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const savingRef = useRef(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    if (!(Number(kg) > 0)) return setProblem('Enter how many kg came in.');
    if (cost && !(Number(cost) > 0)) return setProblem('Enter what you paid for 1 kg.');
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    let added = isAdded;
    try {
      if (!added) {
        onStockChanged([await adjustStock(loose.id, Number(kg), 'RESTOCK')]);
        added = true;
        setIsAdded(true);
      }
      if (cost && Number(cost) !== loose.cost_rupees) {
        await setCost(loose.id, Number(cost));
        // Already saved: a failed refresh is no reason to report an error.
        await onRefresh().catch(() => {});
      }
      onSaved(Number(kg));
      close();
    } catch (error) {
      setProblem(
        added
          ? `The kg were added, but the price was not saved. ${errorMessage(error)}`
          : errorMessage(error)
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Dialog
      title="Restock"
      detail={`${looseProduct.name}, ${formatKg(loose.stock_quantity)} in stock`}
      Icon={Scale}
      leaving={leaving}
      onClose={saving ? () => {} : close}
    >
      <form
        noValidate
        onSubmit={(e) => void handleSubmit(e)}
        onChange={() => setProblem('')}
        className="space-y-4"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className={LABEL}>
            Kg that came in
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="50"
              disabled={saving || isAdded}
              value={kg}
              onChange={(e) =>
                /^\d{0,5}(\.\d{0,3})?$/.test(e.target.value) && setKg(e.target.value)
              }
              className={`${INPUT} font-normal tabular-nums`}
            />
          </label>
          <label className={LABEL}>
            You paid for 1 kg (₹)
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="With GST"
              disabled={saving}
              value={cost}
              onChange={(e) => MONEY.test(e.target.value) && setCostText(e.target.value)}
              className={`${INPUT} font-normal tabular-nums`}
            />
          </label>
        </div>
        <p className="text-xs leading-relaxed text-stone-600">
          Did it come with a supplier&apos;s bill? Add it in Purchases instead, so the supplier and
          the GST you paid are saved too.
        </p>
        <DialogButtons problem={problem} saving={saving} label="Add Stock" onCancel={close} />
      </form>
    </Dialog>
  );
};
