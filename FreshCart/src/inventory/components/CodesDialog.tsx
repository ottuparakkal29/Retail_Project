import React, { useRef, useState } from 'react';
import { ScanBarcode } from 'lucide-react';

import { errorMessage, setVariantCodes, ShopType } from '../api';
import { ProductVariant } from '../types/inventory';
import { cartonBarcodeFor, isGtin, validateEan13 } from '../utils/barcode';
import { bulkLot } from '../utils/bulk';
import { DialogButtons } from './repacking/LooseDialog';
import { Dialog } from './team/Dialog';
import { INPUT, LABEL, PLAIN } from './team/styles';
import { useClosing } from './team/useClosing';

interface CodesDialogProps {
  productName: string;
  variant: ProductVariant;
  shopType: ShopType;
  onClose: () => void;
  onSaved: (variant: ProductVariant) => void;
}

/** The barcode of an item, the one on its carton, and how long it stays good. */
export const CodesDialog: React.FC<CodesDialogProps> = ({
  productName,
  variant,
  shopType,
  onClose,
  onSaved,
}) => {
  const { leaving, close } = useClosing(onClose);
  // Only the factory changes or makes up the codes of its own items.
  const isLocked = shopType === 'wholesaler' && !!variant.is_branded;
  const [barcode, setBarcode] = useState(variant.barcode_value);
  const [carton, setCarton] = useState(variant.carton_barcode ?? '');
  const [inside, setInside] = useState(String(variant.carton_quantity ?? ''));
  const [shelfLife, setShelfLife] = useState(String(variant.shelf_life_days ?? ''));
  const [problem, setProblem] = useState('');
  const lot = bulkLot({ ...variant, carton_quantity: Number(inside) || null });
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const savingRef = useRef(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    const code = barcode.trim();
    if (code.length < 3) return setProblem('Enter the barcode.');
    if (/^\d{13}$/.test(code) && code !== variant.barcode_value && !validateEan13(code))
      return setProblem('That barcode is not right. Check its 13 digits.');
    if (carton && !isGtin(carton))
      return setProblem('The carton barcode has 13 or 14 digits, and this one is not right.');
    if (carton && !inside) return setProblem('Enter how many packs are in the carton.');
    if (inside && !(Number(inside) >= 2 && Number(inside) <= 10000))
      return setProblem(
        variant.is_loose ? 'A sack holds 2 to 10000 kg.' : 'A carton holds 2 to 10000 packs.'
      );
    if (shelfLife && !(Number(shelfLife) >= 1 && Number(shelfLife) <= 3650))
      return setProblem('The days it stays good must be 1 to 3650.');
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    try {
      onSaved(
        await setVariantCodes(variant.id, {
          barcode: code,
          cartonBarcode: carton,
          cartonQuantity: inside ? Number(inside) : null,
          shelfLifeDays: shelfLife ? Number(shelfLife) : null,
        })
      );
      close();
    } catch (error) {
      setProblem(errorMessage(error));
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Dialog
      title="Barcodes"
      detail={`${productName}, ${variant.label}`}
      Icon={ScanBarcode}
      leaving={leaving}
      onClose={close}
    >
      <form
        noValidate
        onSubmit={(e) => void handleSubmit(e)}
        onChange={() => setProblem('')}
        className="space-y-4"
      >
        {isLocked && (
          <p className="rounded-xl bg-amber-50 px-3.5 py-3 text-xs leading-relaxed text-amber-900">
            This is a branded factory item, so its barcode cannot be changed. You can scan the
            carton’s barcode if it is not here yet.
          </p>
        )}
        <label className={LABEL}>
          Barcode on the pack
          <input
            type="text"
            autoComplete="off"
            maxLength={36}
            disabled={saving || isLocked}
            value={barcode}
            onChange={(e) => setBarcode(e.target.value)}
            className={`${INPUT} font-mono font-normal tabular-nums disabled:text-slate-500`}
          />
        </label>
        {!variant.is_loose && (
          <>
            <div>
              <label htmlFor="carton-code" className={LABEL}>
                Barcode on the carton
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="carton-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={14}
                  placeholder="Scan it, or leave empty"
                  disabled={saving || (isLocked && !!variant.carton_barcode)}
                  value={carton}
                  onChange={(e) => setCarton(e.target.value.replace(/\D/g, ''))}
                  className={`${INPUT} !mt-0 min-w-0 font-mono tabular-nums disabled:text-slate-500`}
                />
                {!isLocked && validateEan13(barcode) && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setCarton(cartonBarcodeFor(barcode.trim()));
                      setProblem('');
                    }}
                    className={PLAIN}
                  >
                    Make code
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className={LABEL}>
                Packs in a carton
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="e.g. 24"
                  disabled={saving}
                  value={inside}
                  onChange={(e) => /^\d{0,5}$/.test(e.target.value) && setInside(e.target.value)}
                  className={`${INPUT} font-normal tabular-nums`}
                />
              </label>
              <label className={LABEL}>
                Stays good (days)
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="e.g. 180"
                  disabled={saving}
                  value={shelfLife}
                  onChange={(e) => /^\d{0,4}$/.test(e.target.value) && setShelfLife(e.target.value)}
                  className={`${INPUT} font-normal tabular-nums`}
                />
              </label>
            </div>
          </>
        )}
        {variant.is_loose && (
          <label className={LABEL}>
            Kg in a full sack
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="e.g. 50 or 100"
              disabled={saving}
              value={inside}
              onChange={(e) => /^\d{0,5}$/.test(e.target.value) && setInside(e.target.value)}
              className={`${INPUT} font-normal tabular-nums`}
            />
          </label>
        )}
        {shopType === 'manufacturer' && (
          <p className="rounded-xl bg-slate-50 px-3.5 py-3 text-xs leading-relaxed text-slate-700">
            Your online shop is only for retailers, wholesalers and distributors.{' '}
            {lot ? (
              <strong className="font-semibold text-[#15803D]">
                They buy this item by the {lot}.
              </strong>
            ) : (
              <strong className="font-semibold text-amber-900">
                They cannot see this item yet.{' '}
                {variant.is_loose
                  ? 'Enter the kg in a full sack, 10 or more.'
                  : 'Enter how many packs are in a carton.'}
              </strong>
            )}
          </p>
        )}
        {barcode.trim() !== variant.barcode_value && (
          <p className="text-xs text-amber-800">
            Stickers you printed with the old barcode will stop working.
          </p>
        )}
        <DialogButtons problem={problem} saving={saving} label="Save Barcodes" onCancel={close} />
      </form>
    </Dialog>
  );
};
