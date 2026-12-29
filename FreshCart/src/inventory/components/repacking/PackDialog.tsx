import React, { useRef, useState } from 'react';
import { Link2, PackagePlus } from 'lucide-react';

import { errorMessage } from '../../api';
import { linkPack } from '../../repackApi';
import { BaseUnit, HsnCode, Product, ProductVariant } from '../../types/inventory';
import { generateEan13, generateSku } from '../../utils/barcode';
import { createId } from '../../utils/format';
import { packKg } from '../../utils/repack';
import { HsnPicker } from '../HsnPicker';
import { Dialog } from '../team/Dialog';
import { INPUT, LABEL, PLAIN } from '../team/styles';
import { useClosing } from '../team/useClosing';
import { CreateProduct, DialogButtons } from './LooseDialog';

const SIZES: { label: string; value: number; unit: BaseUnit }[] = [
  { label: '250 g', value: 250, unit: 'g' },
  { label: '500 g', value: 500, unit: 'g' },
  { label: '1 kg', value: 1, unit: 'kg' },
  { label: '2 kg', value: 2, unit: 'kg' },
  { label: '5 kg', value: 5, unit: 'kg' },
];

interface PackDialogProps {
  loose: ProductVariant;
  looseProduct: Product;
  products: Product[];
  variants: ProductVariant[];
  hsnCodes: HsnCode[];
  takenBarcodes: Set<string>;
  onCreateProduct: CreateProduct;
  onRefresh: () => Promise<unknown>;
  onClose: () => void;
}

/** Adds the packs a loose item is packed into: new ones, or ones the shop already has. */
export const PackDialog: React.FC<PackDialogProps> = ({
  loose,
  looseProduct,
  products,
  variants,
  hsnCodes,
  takenBarcodes,
  onCreateProduct,
  onRefresh,
  onClose,
}) => {
  const { leaving, close } = useClosing(onClose);
  const [name, setName] = useState(() => looseProduct.name.replace(/[\s,(-]*\bloose\b\)?/i, ''));
  // Loose goods are often free of GST while packed ones are not, so this can be another code.
  const [hsnCode, setHsnCode] = useState(() => {
    const code = looseProduct.hsn_code;
    const isLooseCode = hsnCodes.some(
      (item) => item.hsn_code === code && /\bloose\b/i.test(item.description)
    );
    if (!code || !isLooseCode) return code;
    // The longer code under a loose one is for the same goods in packs. Left empty when there is
    // none, so that nobody keeps the 0% of loose goods by mistake.
    const packed = hsnCodes.find(
      (item) => item.hsn_code.startsWith(code) && /\bpre-packed\b/i.test(item.description)
    );
    return packed?.hsn_code ?? null;
  });
  const [shelfLife, setShelfLife] = useState('');
  // The price of each chosen size, by its label.
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [linkId, setLinkId] = useState('');
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const savingRef = useRef(false);

  const existing = variants.flatMap((variant) => {
    const product = products.find((p) => p.id === variant.product_id);
    return product &&
      !variant.is_loose &&
      !variant.is_branded &&
      !variant.bulk_variant_id &&
      packKg(variant)
      ? [{ id: variant.id, label: `${product.name}, ${variant.label}` }]
      : [];
  });

  /** Runs a save once at a time and closes the dialog when it worked. */
  const run = async (save: () => Promise<string>) => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    const failed = await save();
    savingRef.current = false;
    setSaving(false);
    if (failed) setProblem(failed);
    else close();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const sizes = SIZES.filter(({ label }) => label in prices);
    const gstRate = hsnCodes.find((item) => item.hsn_code === hsnCode)?.gst_rate ?? null;
    if (name.trim().length < 2) return setProblem('Enter the name printed on the pack.');
    if (sizes.length === 0) return setProblem('Choose at least one pack size.');
    const unpriced = sizes.find(({ label }) => !(Number(prices[label]) > 0));
    if (unpriced) return setProblem(`Enter the MRP of the ${unpriced.label} pack.`);
    if (gstRate === null) return setProblem('Choose the HSN code from the list.');
    if (shelfLife && !(Number(shelfLife) >= 1 && Number(shelfLife) <= 3650))
      return setProblem('The days it stays good must be 1 to 3650.');

    void run(async () => {
      const now = new Date().toISOString();
      const productId = createId('prod');
      const taken = new Set(takenBarcodes);
      const packs = sizes.map(({ label, value, unit }): ProductVariant => {
        const barcode = generateEan13(taken);
        taken.add(barcode);
        return {
          id: createId('var'),
          product_id: productId,
          sku: generateSku(name, value, unit),
          label: `${label} Pack`,
          weight_value: value,
          weight_unit: unit,
          price_rupees: Number(prices[label]),
          base_price_rupees: null,
          cost_rupees: null,
          pack_quantity: 1,
          stock_quantity: 0,
          low_stock_threshold: 5,
          barcode_value: barcode,
          barcode_format: 'EAN13',
          bulk_variant_id: loose.id,
          shelf_life_days: shelfLife ? Number(shelfLife) : null,
          is_active: true,
          updated_at: now,
        };
      });
      const saved = await onCreateProduct(
        {
          id: productId,
          org_id: '', // The database fills in the signed-in shop.
          name: name.trim(),
          description: '',
          category: looseProduct.category,
          base_unit: 'kg',
          hsn_code: hsnCode,
          gst_rate: gstRate,
          is_tax_inclusive: true,
          is_active: true,
          created_at: now,
        },
        packs,
        null
      );
      return saved ? '' : 'The packs were not saved. Please try again.';
    });
  };

  const handleLink = () =>
    run(async () => {
      try {
        await linkPack(loose.id, linkId, true);
      } catch (error) {
        return errorMessage(error);
      }
      // Already saved: a failed refresh is no reason to report an error.
      await onRefresh().catch(() => {});
      return '';
    });

  return (
    <Dialog
      title="Add Pack Sizes"
      detail={`Packs you make from ${looseProduct.name}`}
      Icon={PackagePlus}
      leaving={leaving}
      onClose={close}
    >
      <form
        noValidate
        onSubmit={handleSubmit}
        onChange={() => setProblem('')}
        className="space-y-4"
      >
        <label className={LABEL}>
          Name on the pack
          <input
            type="text"
            autoComplete="off"
            maxLength={100}
            disabled={saving}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={`${INPUT} font-normal`}
          />
        </label>
        <fieldset>
          <legend className={LABEL}>Sizes, and the MRP of each</legend>
          <div className="mt-1.5 space-y-2">
            {SIZES.map(({ label }) => {
              const isChosen = label in prices;
              return (
                <div key={label} className="flex h-11 items-center gap-3">
                  <label className="flex flex-1 items-center gap-2.5 text-sm text-slate-800">
                    <input
                      type="checkbox"
                      disabled={saving}
                      checked={isChosen}
                      onChange={(e) => {
                        const next = { ...prices };
                        if (e.target.checked) next[label] = '';
                        else delete next[label];
                        setPrices(next);
                      }}
                      className="h-4 w-4 accent-[#15803D]"
                    />
                    {label}
                  </label>
                  <span className="relative w-32">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500"
                    >
                      ₹
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      aria-label={`MRP of the ${label} pack`}
                      disabled={saving}
                      value={prices[label] ?? ''}
                      // Typing a price chooses the size too.
                      onChange={(e) =>
                        /^\d{0,6}(\.\d{0,2})?$/.test(e.target.value) &&
                        setPrices({ ...prices, [label]: e.target.value })
                      }
                      className={`${INPUT} !mt-0 pl-7 tabular-nums`}
                    />
                  </span>
                </div>
              );
            })}
          </div>
        </fieldset>
        <div>
          <label htmlFor="pack-hsn" className={`${LABEL} mb-1.5`}>
            HSN code and GST of the pack
          </label>
          <HsnPicker id="pack-hsn" codes={hsnCodes} value={hsnCode} onChange={setHsnCode} inline />
          <p className="mt-1.5 text-xs text-slate-600">
            Packed goods often have another GST rate than loose ones. Check that this is right.
          </p>
        </div>
        <label className={LABEL}>
          Stays good for (days)
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            placeholder="e.g. 180. Fills in the best-before date."
            disabled={saving}
            value={shelfLife}
            onChange={(e) => /^\d{0,4}$/.test(e.target.value) && setShelfLife(e.target.value)}
            className={`${INPUT} font-normal tabular-nums`}
          />
        </label>
        <p className="text-xs text-slate-600">
          Each size gets its own new barcode that starts with 200.
        </p>
        <DialogButtons problem={problem} saving={saving} label="Save Packs" onCancel={close} />
        {existing.length > 0 && (
          <div className="border-t border-slate-200 pt-4">
            <label htmlFor="link-pack" className={LABEL}>
              Or use a pack you already have
            </label>
            <div className="mt-1.5 flex gap-2">
              <select
                id="link-pack"
                disabled={saving}
                value={linkId}
                onChange={(e) => setLinkId(e.target.value)}
                className={`${INPUT} !mt-0 min-w-0`}
              >
                <option value="">Choose a pack</option>
                {existing.map(({ id, label }) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={saving || !linkId}
                onClick={() => void handleLink()}
                className={PLAIN}
              >
                <Link2 className="h-4 w-4" aria-hidden="true" />
                Use it
              </button>
            </div>
          </div>
        )}
      </form>
    </Dialog>
  );
};
