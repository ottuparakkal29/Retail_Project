import React, { useRef, useState } from 'react';
import { Check, Wheat } from 'lucide-react';

import { DEFAULT_CATEGORIES, HsnCode, Product, ProductVariant } from '../../types/inventory';
import { generateEan13, generateSku } from '../../utils/barcode';
import { createId } from '../../utils/format';
import { HsnPicker } from '../HsnPicker';
import { Dialog } from '../team/Dialog';
import { GREEN, INPUT, LABEL, PLAIN } from '../team/styles';
import { useClosing } from '../team/useClosing';

/** Saves a product; null when that failed, and then a message was shown. */
export type CreateProduct = (
  product: Product,
  variants: ProductVariant[],
  image: Blob | null
) => Promise<{ product: Product; variants: ProductVariant[] } | null>;

interface LooseDialogProps {
  hsnCodes: HsnCode[];
  takenBarcodes: Set<string>;
  onCreateProduct: CreateProduct;
  onClose: () => void;
  onAdded: (looseId: string) => void;
}

/** Adds something that is kept in bulk and counted in kg. */
export const LooseDialog: React.FC<LooseDialogProps> = ({
  hsnCodes,
  takenBarcodes,
  onCreateProduct,
  onClose,
  onAdded,
}) => {
  const { leaving, close } = useClosing(onClose);
  const [name, setName] = useState('');
  const [category, setCategory] = useState(DEFAULT_CATEGORIES[0]);
  const [hsnCode, setHsnCode] = useState<string | null>(null);
  const [stock, setStock] = useState('');
  const [price, setPrice] = useState('');
  const [cost, setCost] = useState('');
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const savingRef = useRef(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    const gstRate = hsnCodes.find((item) => item.hsn_code === hsnCode)?.gst_rate ?? null;
    if (name.trim().length < 2) return setProblem('Enter the name of the item.');
    if (gstRate === null) return setProblem('Choose its HSN code from the list.');
    if (!(Number(price) > 0)) return setProblem('Enter the selling price for 1 kg.');
    if (cost && !(Number(cost) > 0)) return setProblem('Enter what you pay, or leave it empty.');
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    const now = new Date().toISOString();
    const productId = createId('prod');
    const saved = await onCreateProduct(
      {
        id: productId,
        org_id: '', // The database fills in the signed-in shop.
        name: name.trim(),
        description: '',
        category,
        base_unit: 'kg',
        hsn_code: hsnCode,
        gst_rate: gstRate,
        is_tax_inclusive: true,
        is_active: true,
        created_at: now,
      },
      [
        {
          id: createId('var'),
          product_id: productId,
          sku: generateSku(name, 1, 'kg'),
          label: 'Loose, 1 kg',
          weight_value: 1,
          weight_unit: 'kg',
          price_rupees: Number(price),
          base_price_rupees: null,
          cost_rupees: cost ? Number(cost) : null,
          pack_quantity: 1,
          stock_quantity: Number(stock),
          low_stock_threshold: 5,
          barcode_value: generateEan13(takenBarcodes),
          barcode_format: 'EAN13',
          is_loose: true,
          is_active: true,
          updated_at: now,
        },
      ],
      null
    );
    savingRef.current = false;
    setSaving(false);
    if (!saved) return setProblem('It was not saved. Please try again.');
    onAdded(saved.variants[0].id);
    close();
  };

  const decimal =
    (places: number, set: (text: string) => void) => (e: { target: HTMLInputElement }) =>
      new RegExp(`^\\d{0,5}(\\.\\d{0,${places}})?$`).test(e.target.value) && set(e.target.value);

  return (
    <Dialog
      title="Add Loose Item"
      detail="Something you buy in sacks and pack yourself. It is counted in kg."
      Icon={Wheat}
      leaving={leaving}
      onClose={close}
    >
      <form
        noValidate
        onSubmit={(e) => void handleSubmit(e)}
        onChange={() => setProblem('')}
        className="space-y-4"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className={LABEL}>
            Item name
            <input
              type="text"
              autoComplete="off"
              maxLength={100}
              placeholder="e.g. Cherupayar loose"
              disabled={saving}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={`${INPUT} font-normal`}
            />
          </label>
          <label className={LABEL}>
            Category
            <select
              disabled={saving}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className={`${INPUT} font-normal`}
            >
              {DEFAULT_CATEGORIES.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </label>
        </div>
        <div>
          <label htmlFor="loose-hsn" className={`${LABEL} mb-1.5`}>
            HSN code and GST
          </label>
          <HsnPicker id="loose-hsn" codes={hsnCodes} value={hsnCode} onChange={setHsnCode} inline />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className={LABEL}>
            In stock now (kg)
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              disabled={saving}
              value={stock}
              onChange={decimal(3, setStock)}
              className={`${INPUT} font-normal tabular-nums`}
            />
          </label>
          <label className={LABEL}>
            Selling price, 1 kg (₹)
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              disabled={saving}
              value={price}
              onChange={decimal(2, setPrice)}
              className={`${INPUT} font-normal tabular-nums`}
            />
          </label>
          <label className={LABEL}>
            You pay, 1 kg (₹)
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="Optional"
              disabled={saving}
              value={cost}
              onChange={decimal(2, setCost)}
              className={`${INPUT} font-normal tabular-nums`}
            />
          </label>
        </div>
        <p className="text-xs leading-relaxed text-slate-600">
          Prices include GST. When a sack arrives later, add its kg in Purchases.
        </p>
        <DialogButtons problem={problem} saving={saving} label="Save Item" onCancel={close} />
      </form>
    </Dialog>
  );
};

export const DialogButtons: React.FC<{
  problem: string;
  saving: boolean;
  label: string;
  onCancel: () => void;
}> = ({ problem, saving, label, onCancel }) => (
  <>
    {problem && (
      <p role="alert" className="text-sm font-medium text-red-700">
        {problem}
      </p>
    )}
    <div className="flex justify-end gap-2.5 pt-1">
      <button type="button" disabled={saving} onClick={onCancel} className={PLAIN}>
        Cancel
      </button>
      <button type="submit" disabled={saving} className={GREEN}>
        <Check className="h-4 w-4" aria-hidden="true" />
        {saving ? 'Saving…' : label}
      </button>
    </div>
  </>
);
