import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  BASE_UNITS,
  BarcodeFormat,
  BaseUnit,
  DEFAULT_CATEGORIES,
  HsnCode,
  PrintableLabelItem,
  Product,
  ProductVariant,
  StockMutationResult,
  TransactionReason,
} from '../types/inventory';
import {
  cartonBarcodeFor,
  generateCode128,
  generateEan13,
  generateSku,
  isGtin,
  isOwnBarcode,
  validateBarcode,
  validateEan13,
} from '../utils/barcode';
import { createId, formatRupees } from '../utils/format';
import { calculateItemGst } from '../utils/gst';
import { marginOf, profitOn } from '../utils/profit';
import { createCategory, errorMessage, loadCategories, ShopType } from '../api';
import { BarcodeLabel } from './BarcodeLabel';
import { CategoryPicker } from './CategoryPicker';
import { HsnPicker } from './HsnPicker';
import { TaxInclusiveToggle } from './ProductGst';
import { ProductImagePicker } from './ProductImagePicker';
import { ProductThumbnail } from './ProductThumbnail';
import { savedTiers, TierDraft, tierProblem, tierUnit } from '../utils/bulkTiers';
import { BulkTierFields } from './BulkTierFields';
import { ScanToAddStock } from './ScanToAddStock';

interface VariantDraft {
  draftId: string;
  label: string;
  weightValue: string;
  weightUnit: BaseUnit;
  priceRupees: string;
  /** What the shop pays for one; may be left empty. */
  costRupees: string;
  /** Units inside; 1 for a single pack. */
  packQuantity: string;
  initialStock: string;
  lowStockThreshold: string;
  sku: string;
  skuManuallyEdited: boolean;
  barcodeFormat: BarcodeFormat;
  barcodeValue: string;
  /** On the outside of a carton; empty when there is none. */
  cartonBarcode: string;
  cartonQuantity: string;
  shelfLifeDays: string;
  bulkTiers: TierDraft[];
}

interface CreateProductViewProps {
  shopId: string;
  shopType: ShopType;
  products: Product[];
  variants: ProductVariant[];
  hsnCodes: HsnCode[];
  onAddStock: (
    variantId: string,
    delta: number,
    reason: TransactionReason
  ) => Promise<StockMutationResult>;
  onOpenCarton: (cartonId: string, unitId: string) => Promise<boolean>;
  existingBarcodes: Set<string>;
  /** Resolves to the saved rows, or null when saving failed. */
  onCreateProduct: (
    product: Product,
    variants: ProductVariant[],
    image: Blob | null
  ) => Promise<{ product: Product; variants: ProductVariant[] } | null>;
  onOpenPrintModal: (items: PrintableLabelItem[]) => void;
  onNavigateInventory: () => void;
}

interface VariantPreset {
  label: string;
  value: number;
  unit: BaseUnit;
  packQuantity?: number;
}

const WEIGHT_PRESETS: VariantPreset[] = [
  { label: '250g', value: 250, unit: 'g' },
  { label: '500g', value: 500, unit: 'g' },
  { label: '1kg', value: 1, unit: 'kg' },
  { label: '2kg', value: 2, unit: 'kg' },
  { label: '5kg', value: 5, unit: 'kg' },
];
const NO_CARTON = { cartonBarcode: '', cartonQuantity: '', shelfLifeDays: '', bulkTiers: [] };

const tierUnitOf = (draft: Pick<VariantDraft, 'cartonQuantity' | 'packQuantity'>) =>
  tierUnit({
    carton_quantity: Number(draft.cartonQuantity) || null,
    pack_quantity: Number(draft.packQuantity) || 1,
  });
const BOX_PRESET: VariantPreset = { label: 'Box of 50', value: 1, unit: 'unit', packQuantity: 50 };

export const CreateProductView: React.FC<CreateProductViewProps> = ({
  shopId,
  shopType,
  products,
  variants,
  hsnCodes,
  onAddStock,
  onOpenCarton,
  existingBarcodes,
  onCreateProduct,
  onOpenPrintModal,
  onNavigateInventory,
}) => {
  // A wholesaler mostly sells factory items, and may not make up barcodes for those.
  const [isBranded, setIsBranded] = useState(shopType === 'wholesaler');
  const [name, setName] = useState('');
  const [category, setCategory] = useState(DEFAULT_CATEGORIES[0]);
  const [addingCategory, setAddingCategory] = useState(false);
  const [savedCategories, setSavedCategories] = useState<string[]>([]);
  const [baseUnit, setBaseUnit] = useState<BaseUnit>('g');
  const [description, setDescription] = useState('');
  const [image, setImage] = useState<Blob | null>(null);
  const [drafts, setDrafts] = useState<VariantDraft[]>(() => {
    const initialBarcode = isBranded ? '' : generateEan13(existingBarcodes);
    return [
      {
        draftId: createId('draft'),
        label: '500g Pack',
        weightValue: '500',
        weightUnit: 'g',
        priceRupees: '120',
        costRupees: '',
        packQuantity: '1',
        initialStock: '0',
        lowStockThreshold: '5',
        sku: 'FC-ITEM-500G',
        skuManuallyEdited: false,
        barcodeFormat: 'EAN13',
        barcodeValue: initialBarcode,
        ...NO_CARTON,
      },
    ];
  });

  useEffect(() => {
    let cancelled = false;
    loadCategories(shopId).then(
      (names) => {
        // Keeps one that was added while these were loading.
        if (!cancelled) setSavedCategories((prev) => [...prev, ...names]);
      },
      () => {
        // The default categories and those of the shop's products can still be chosen.
      }
    );
    return () => {
      cancelled = true;
    };
  }, [shopId]);

  const categories = useMemo(() => {
    const byName = new Map<string, string>();
    const names = [...savedCategories, ...products.map((p) => p.category), ...DEFAULT_CATEGORIES];
    for (const name of names) {
      if (!byName.has(name.toLowerCase())) byName.set(name.toLowerCase(), name);
    }
    return [...byName.values()].sort((a, b) => a.localeCompare(b));
  }, [savedCategories, products]);

  const handleAddCategory = async (newName: string): Promise<string | null> => {
    try {
      const saved = await createCategory(newName);
      setSavedCategories((prev) => [saved, ...prev]);
      setCategory(saved);
      return null;
    } catch (error) {
      return errorMessage(error);
    }
  };

  const [hsnCode, setHsnCode] = useState<string | null>(null);
  const [isTaxInclusive, setIsTaxInclusive] = useState(true);
  const gstRate = hsnCodes.find((item) => item.hsn_code === hsnCode)?.gst_rate ?? null;

  // Scanned here, so really printed on the item. A factory may use a code that starts with 200.
  const [scannedCodes, setScannedCodes] = useState<Set<string>>(() => new Set());
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a second submit in the same moment; a ref does not.
  const savingRef = useRef(false);
  const [createdResult, setCreatedResult] = useState<{
    product: Product;
    variants: ProductVariant[];
  } | null>(null);

  const getAllTakenBarcodes = (excludeDraftId?: string, currentDrafts: VariantDraft[] = drafts) => {
    const set = new Set<string>(existingBarcodes);
    for (const d of currentDrafts) {
      if (d.draftId !== excludeDraftId && d.barcodeValue.trim()) {
        set.add(d.barcodeValue.trim());
      }
    }
    return set;
  };

  const handleNameChange = (nextName: string) => {
    setName(nextName);
    setDrafts((prev) =>
      prev.map((d) =>
        d.skuManuallyEdited
          ? d
          : { ...d, sku: generateSku(nextName, d.weightValue || '1', d.weightUnit) }
      )
    );
  };

  const appendVariantRow = (preset?: VariantPreset) => {
    const taken = getAllTakenBarcodes();
    const wVal = preset ? String(preset.value) : '1';
    const wUnit = preset ? preset.unit : baseUnit;
    const rowLabel = preset
      ? preset.packQuantity
        ? preset.label
        : `${preset.label} Pack`
      : `1 ${wUnit} Pack`;
    const format: BarcodeFormat = 'EAN13';
    const barcodeValue = isBranded ? '' : generateEan13(taken);

    setDrafts((prev) => [
      ...prev,
      {
        draftId: createId('draft'),
        label: rowLabel,
        weightValue: wVal,
        weightUnit: wUnit,
        priceRupees: '',
        costRupees: '',
        packQuantity: String(preset?.packQuantity ?? 1),
        initialStock: '0',
        lowStockThreshold: '5',
        sku: generateSku(name, wVal, wUnit),
        skuManuallyEdited: false,
        barcodeFormat: format,
        barcodeValue,
        ...NO_CARTON,
      },
    ]);
  };

  const updateDraft = (draftId: string, patch: Partial<VariantDraft>) => {
    setDrafts((prev) => prev.map((d) => (d.draftId === draftId ? { ...d, ...patch } : d)));
  };

  const handleWeightChange = (draftId: string, weightValue: string, weightUnit: BaseUnit) => {
    setDrafts((prev) =>
      prev.map((d) => {
        if (d.draftId !== draftId) return d;
        return {
          ...d,
          weightValue,
          weightUnit,
          sku: d.skuManuallyEdited ? d.sku : generateSku(name, weightValue || '1', weightUnit),
        };
      })
    );
  };

  /** Made-up barcodes go away on factory items and come back on the shop's own. */
  const handleBrandedChange = (nextBranded: boolean) => {
    if (nextBranded === isBranded) return;
    setIsBranded(nextBranded);
    const taken = getAllTakenBarcodes();
    setDrafts((prev) =>
      prev.map((d) => {
        if (nextBranded)
          return {
            ...d,
            barcodeValue: isOwnBarcode(d.barcodeValue) ? '' : d.barcodeValue,
            cartonBarcode: isOwnBarcode(d.cartonBarcode) ? '' : d.cartonBarcode,
          };
        if (d.barcodeValue.trim()) return d;
        const barcodeValue = generateEan13(taken);
        taken.add(barcodeValue);
        return { ...d, barcodeFormat: 'EAN13', barcodeValue };
      })
    );
  };

  const handleFormatToggle = (draftId: string, nextFormat: BarcodeFormat) => {
    setDrafts((prev) => {
      const taken = getAllTakenBarcodes(draftId, prev);
      return prev.map((d) => {
        if (d.draftId !== draftId || d.barcodeFormat === nextFormat) return d;
        // The barcode of a factory item is only ever scanned or typed.
        if (isBranded) return { ...d, barcodeFormat: nextFormat };
        const nextBarcode =
          nextFormat === 'EAN13'
            ? generateEan13(taken)
            : generateCode128(name, d.weightValue || '1', d.weightUnit, taken);
        return { ...d, barcodeFormat: nextFormat, barcodeValue: nextBarcode };
      });
    });
  };

  const handleRegenerateBarcode = (draftId: string) => {
    setDrafts((prev) => {
      const taken = getAllTakenBarcodes(draftId, prev);
      return prev.map((d) => {
        if (d.draftId !== draftId) return d;
        const nextBarcode =
          d.barcodeFormat === 'EAN13'
            ? generateEan13(taken)
            : generateCode128(name, d.weightValue || '1', d.weightUnit, taken);
        return { ...d, barcodeValue: nextBarcode };
      });
    });
  };

  // A manufacturer's barcode replaces the generated one on the first variant.
  const handleUnknownBarcode = (barcode: string) => {
    document.getElementById('product-name')?.focus();
    if (barcode.length === 14 && isGtin(barcode)) {
      setDrafts((prev) =>
        prev.map((d, index) => (index === 0 ? { ...d, cartonBarcode: barcode } : d))
      );
      return;
    }
    setScannedCodes((prev) => new Set(prev).add(barcode.trim()));
    const barcodeFormat: BarcodeFormat = validateBarcode(barcode, 'EAN13').valid
      ? 'EAN13'
      : 'CODE128';
    setDrafts((prev) =>
      prev.map((d, index) => (index === 0 ? { ...d, barcodeFormat, barcodeValue: barcode } : d))
    );
  };

  const handleRemoveRow = (draftId: string) => {
    setDrafts((prev) => prev.filter((d) => d.draftId !== draftId));
  };

  const validation = useMemo(() => {
    const barcodeCounts = new Map<string, number>();
    for (const d of drafts) {
      const trimmed = d.barcodeValue.trim();
      if (trimmed) {
        barcodeCounts.set(trimmed, (barcodeCounts.get(trimmed) ?? 0) + 1);
      }
    }

    const rowErrors: Record<string, string[]> = {};
    let hasError = false;

    if (!name.trim()) hasError = true;
    if (drafts.length === 0) hasError = true;

    for (const d of drafts) {
      const errs: string[] = [];
      if (!d.label.trim()) errs.push('Variant label is required.');
      const w = parseFloat(d.weightValue);
      if (!Number.isFinite(w) || w <= 0) errs.push('Weight must be greater than 0.');
      const p = parseFloat(d.priceRupees);
      if (!Number.isFinite(p) || p <= 0) errs.push('Price (₹) must be greater than 0.');
      const c = Number(d.costRupees);
      if (d.costRupees !== '' && (!Number.isFinite(c) || c <= 0 || c > 999999)) {
        errs.push('Buying price must be greater than 0, or left empty.');
      }
      const units = Number(d.packQuantity);
      if (!Number.isInteger(units) || units < 1 || units > 10000) {
        errs.push('Units inside must be a whole number, 1 to 10000.');
      }
      const s = parseInt(d.initialStock, 10);
      if (!Number.isFinite(s) || s < 0) errs.push('Initial stock must be 0 or higher.');
      const t = parseInt(d.lowStockThreshold, 10);
      if (!Number.isFinite(t) || t < 0) errs.push('Low-stock threshold must be 0 or higher.');
      if (!d.sku.trim()) errs.push('SKU is required.');

      const bcCheck = validateBarcode(d.barcodeValue, d.barcodeFormat);
      if (!bcCheck.valid && bcCheck.message) {
        errs.push(bcCheck.message);
      } else {
        const trimmed = d.barcodeValue.trim();
        if (existingBarcodes.has(trimmed)) {
          errs.push('Barcode already exists in your catalog.');
        } else if ((barcodeCounts.get(trimmed) ?? 0) > 1) {
          errs.push('Duplicate barcode inside this form.');
        }
      }

      const carton = d.cartonBarcode.trim();
      const inside = Number(d.cartonQuantity);
      if (carton && !isGtin(carton)) {
        errs.push('The carton barcode must have 13 or 14 digits, with a right check digit.');
      } else if (
        carton &&
        (existingBarcodes.has(carton) ||
          barcodeCounts.has(carton) ||
          variants.some((v) => v.carton_barcode === carton) ||
          drafts.some((other) => other !== d && other.cartonBarcode.trim() === carton))
      ) {
        errs.push('The carton barcode is already used.');
      }
      if (carton && !d.cartonQuantity) {
        errs.push('Enter how many packs are in the carton.');
      } else if (d.cartonQuantity && (!Number.isInteger(inside) || inside < 2 || inside > 10000)) {
        errs.push('A carton holds 2 to 10000 packs.');
      }
      const days = Number(d.shelfLifeDays);
      if (d.shelfLifeDays && (!Number.isInteger(days) || days < 1 || days > 3650)) {
        errs.push('The days it stays good must be 1 to 3650.');
      }
      const usual = parseFloat(d.priceRupees);
      if (d.bulkTiers.length > 0 && usual > 0) {
        const withGst = calculateItemGst({ price: usual, gstRate: gstRate ?? 0, isTaxInclusive });
        const found = tierProblem(d.bulkTiers, tierUnitOf(d), withGst.total);
        if (found) errs.push(found);
      }
      if (isBranded && isOwnBarcode(d.barcodeValue) && !scannedCodes.has(d.barcodeValue.trim())) {
        errs.push('Scan the barcode printed on the branded item.');
      }

      if (errs.length > 0) {
        rowErrors[d.draftId] = errs;
        hasError = true;
      }
    }

    return { hasError, rowErrors, nameError: !name.trim() ? 'Product name is required.' : '' };
  }, [name, drafts, existingBarcodes, variants, isBranded, scannedCodes, gstRate, isTaxInclusive]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitAttempted(true);
    if (validation.hasError || gstRate === null || addingCategory || savingRef.current) return;

    const now = new Date().toISOString();
    const productId = createId('prod');
    const newProduct: Product = {
      id: productId,
      org_id: '', // The database fills in the signed-in shop.
      name: name.trim(),
      description: description.trim(),
      category,
      base_unit: baseUnit,
      hsn_code: hsnCode,
      gst_rate: gstRate,
      is_tax_inclusive: isTaxInclusive,
      is_active: true,
      created_at: now,
    };

    const newVariants: ProductVariant[] = drafts.map((d) => ({
      id: createId('var'),
      product_id: productId,
      sku: d.sku.trim().toUpperCase(),
      label: d.label.trim(),
      weight_value: parseFloat(d.weightValue),
      weight_unit: d.weightUnit,
      // The database adds the GST when it is on top.
      price_rupees: parseFloat(d.priceRupees),
      base_price_rupees: null,
      cost_rupees: d.costRupees === '' ? null : parseFloat(d.costRupees),
      pack_quantity: Number(d.packQuantity),
      stock_quantity: parseInt(d.initialStock, 10),
      low_stock_threshold: parseInt(d.lowStockThreshold, 10),
      barcode_value: d.barcodeValue.trim(),
      barcode_format: d.barcodeFormat,
      carton_barcode: d.cartonBarcode.trim() || null,
      carton_quantity: d.cartonQuantity ? Number(d.cartonQuantity) : null,
      shelf_life_days: d.shelfLifeDays ? Number(d.shelfLifeDays) : null,
      is_branded: isBranded,
      bulk_tiers: d.bulkTiers.length > 0 ? savedTiers(d.bulkTiers, tierUnitOf(d)) : null,
      is_active: true,
      updated_at: now,
    }));

    savingRef.current = true;
    setSaving(true);
    const saved = await onCreateProduct(newProduct, newVariants, image);
    savingRef.current = false;
    setSaving(false);
    if (saved) setCreatedResult(saved);
  };

  const handleResetForm = () => {
    const freshBarcode = isBranded ? '' : generateEan13(existingBarcodes);
    setName('');
    setCategory(DEFAULT_CATEGORIES[0]);
    setAddingCategory(false);
    setBaseUnit('g');
    setDescription('');
    setHsnCode(null);
    setIsTaxInclusive(true);
    setImage(null);
    setDrafts([
      {
        draftId: createId('draft'),
        label: '500g Pack',
        weightValue: '500',
        weightUnit: 'g',
        priceRupees: '',
        costRupees: '',
        packQuantity: '1',
        initialStock: '0',
        lowStockThreshold: '5',
        sku: 'FC-ITEM-500G',
        skuManuallyEdited: false,
        barcodeFormat: 'EAN13',
        barcodeValue: freshBarcode,
        ...NO_CARTON,
      },
    ]);
    setSubmitAttempted(false);
    setCreatedResult(null);
  };

  if (createdResult) {
    const printableItems: PrintableLabelItem[] = createdResult.variants.map((v) => ({
      productName: createdResult.product.name,
      variant: v,
    }));

    return (
      <div className="space-y-6">
        <div className="rounded-lg border border-emerald-200 bg-[#F0FDF4] p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            {createdResult.product.image_url ? (
              <ProductThumbnail
                src={createdResult.product.image_url}
                alt={createdResult.product.name}
                size="lg"
              />
            ) : (
              <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0 mt-0.5" />
            )}
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                {createdResult.product.name} saved
              </h1>
              <p className="mt-0.5 text-sm text-slate-700">
                {createdResult.product.category} · {createdResult.variants.length}{' '}
                {createdResult.variants.length === 1 ? 'variant' : 'variants'} added to live inventory
                with unique barcodes ready to scan or print.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleResetForm}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Create Another
            </button>
            <button
              type="button"
              onClick={onNavigateInventory}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              View in Inventory
            </button>
            <button
              type="button"
              onClick={() => onOpenPrintModal(printableItems)}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
            >
              <Printer className="h-4 w-4" />
              Print All Labels
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-6">
          <h2 className="text-base font-semibold text-slate-900">Generated Thermal Labels (2 × 1 in)</h2>
          <p className="mt-0.5 text-sm text-slate-600">
            Every barcode below is mathematically validated and immediately active in Scanner &amp; POS.
          </p>
          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {createdResult.variants.map((variant) => (
              <div key={variant.id} className="space-y-2.5">
                <BarcodeLabel
                  mode="sticker"
                  productName={createdResult.product.name}
                  weightLabel={variant.label}
                  sku={variant.sku}
                  priceRupees={variant.price_rupees}
                  barcodeValue={variant.barcode_value}
                  barcodeFormat={variant.barcode_format}
                />
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span className="tabular-nums">
                    Stock: <strong className="font-medium text-slate-900">{variant.stock_quantity}</strong> ·{' '}
                    {formatRupees(variant.price_rupees)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenPrintModal([{ productName: createdResult.product.name, variant }])
                    }
                    className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print / Export
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <ScanToAddStock
        products={products}
        variants={variants}
        onAddStock={onAddStock}
        onOpenCarton={onOpenCarton}
        onUnknownBarcode={handleUnknownBarcode}
      />
      <form onSubmit={handleSubmit} className="space-y-6" noValidate>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Create Master Product
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Define a grocery product, add weight variants with quick presets, and generate unique EAN-13 or Code 128 barcodes.
            </p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="disabled:opacity-60 inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
          >
            {saving ? 'Saving…' : 'Save Product & Variants'}
          </button>
        </div>

        {/* Master Product Form */}
        <section className="rounded-lg border border-slate-200 bg-white p-6">
          <h2 className="text-base font-semibold text-slate-900">Product Details</h2>
          <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-6">
              <label htmlFor="product-name" className="block text-xs font-medium text-slate-700">
                Product Name <span className="text-red-600">*</span>
              </label>
              <input
                id="product-name"
                type="text"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="e.g. Organic Red Matta Rice"
                className={`mt-1 w-full rounded-md border px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                  submitAttempted && validation.nameError
                    ? 'border-red-400 focus:border-red-500 focus:ring-red-500/15'
                    : 'border-slate-300 focus:border-emerald-600 focus:ring-emerald-600/15'
                }`}
              />
              {submitAttempted && validation.nameError && (
                <p className="mt-1 text-xs text-red-600">{validation.nameError}</p>
              )}
            </div>

            <div className="md:col-span-3">
              <CategoryPicker
                categories={categories}
                value={categories.find((c) => c.toLowerCase() === category.toLowerCase()) ?? category}
                onChange={setCategory}
                adding={addingCategory}
                onAddingChange={setAddingCategory}
                onAdd={handleAddCategory}
                unfinished={submitAttempted && addingCategory}
              />
            </div>

            <div className="md:col-span-3">
              <label htmlFor="product-base-unit" className="block text-xs font-medium text-slate-700">
                Base Unit
              </label>
              <select
                id="product-base-unit"
                value={baseUnit}
                onChange={(e) => setBaseUnit(e.target.value as BaseUnit)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
              >
                {BASE_UNITS.map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-6">
              <label htmlFor="product-hsn" className="mb-1 block text-xs font-medium text-slate-700">
                HSN code and GST <span className="text-red-600">*</span>
              </label>
              <HsnPicker
                id="product-hsn"
                codes={hsnCodes}
                value={hsnCode}
                onChange={setHsnCode}
                invalid={submitAttempted && gstRate === null}
              />
              {submitAttempted && gstRate === null && (
                <p role="alert" className="mt-1 text-xs text-red-600">
                  Choose an HSN code from the list.
                </p>
              )}
            </div>
            <div className="md:col-span-6 md:pt-5">
              <TaxInclusiveToggle checked={isTaxInclusive} onChange={setIsTaxInclusive} />
              <p className="text-xs text-slate-600">
                {isTaxInclusive
                  ? 'Customers pay exactly the price you type.'
                  : 'GST is added on top of the price you type.'}
              </p>
            </div>

            <div className="md:col-span-12">
              <ProductImagePicker image={image} onChange={setImage} />
            </div>

            <div className="md:col-span-12">
              <label htmlFor="product-desc" className="block text-xs font-medium text-slate-700">
                Description
              </label>
              <textarea
                id="product-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Origin, grade, packaging notes, or storage instructions…"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
              />
            </div>
          </div>
        </section>

        {shopType === 'wholesaler' && (
          <section
            role="group"
            aria-label="Whose item is it"
            className="rounded-lg border border-slate-200 bg-white p-4 sm:p-6"
          >
            <h2 className="text-base font-semibold text-slate-900">Whose item is it?</h2>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[
                {
                  branded: true,
                  label: 'Branded factory item',
                  hint: 'It already has a barcode. Scan that one.',
                },
                {
                  branded: false,
                  label: 'My own or unbranded item',
                  hint: 'You get a new barcode that starts with 200.',
                },
              ].map(({ branded, label, hint }) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={isBranded === branded}
                  onClick={() => handleBrandedChange(branded)}
                  className={`rounded-md border px-4 py-3 text-left transition-colors ${
                    isBranded === branded
                      ? 'border-emerald-600 bg-[#F0FDF4] text-emerald-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="block text-sm font-medium">{label}</span>
                  <span className="block text-xs text-slate-600">{hint}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Dynamic Weight Variants Builder */}
        <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Weight Variants &amp; Barcodes</h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {drafts.length} {drafts.length === 1 ? 'variant' : 'variants'} configured · Barcodes are checked for uniqueness automatically
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {WEIGHT_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => appendVariantRow(preset)}
                  className="rounded-md border border-emerald-200 bg-[#F0FDF4] px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100/80 transition-colors whitespace-nowrap shrink-0"
                >
                  + {preset.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => appendVariantRow(BOX_PRESET)}
                className="rounded-md border border-emerald-200 bg-[#F0FDF4] px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100/80 transition-colors whitespace-nowrap shrink-0"
              >
                + Box
              </button>
              <button
                type="button"
                onClick={() => appendVariantRow()}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Custom
              </button>
            </div>
          </div>

          {drafts.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-600">
              Add at least one weight variant using the quick-preset buttons above.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {drafts.map((draft, index) => {
                const errs = validation.rowErrors[draft.draftId] ?? [];
                const price = parseFloat(draft.priceRupees);
                const gst =
                  gstRate !== null && price > 0
                    ? calculateItemGst({ price, gstRate, isTaxInclusive })
                    : null;
                const cost = parseFloat(draft.costRupees);
                const earned = gst && cost > 0 ? profitOn(gst.total, cost, gstRate) : null;
                const showBarcodeErr =
                  draft.barcodeValue.trim() !== '' &&
                  (!validateBarcode(draft.barcodeValue, draft.barcodeFormat).valid ||
                    existingBarcodes.has(draft.barcodeValue.trim()));

                return (
                  <div key={draft.draftId} className="p-6 space-y-4">
                    <div className="flex items-center justify-between gap-4">
                      <p className="text-xs font-semibold text-slate-500 tabular-nums">
                        Variant {index + 1}
                      </p>
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(draft.draftId)}
                        disabled={drafts.length === 1}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-red-600 disabled:opacity-35 whitespace-nowrap"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                      {/* Left fields */}
                      <div className="lg:col-span-9 grid grid-cols-2 sm:grid-cols-6 gap-3">
                        <div className="col-span-2">
                          <label className="block text-xs font-medium text-slate-700">
                            Variant Label
                          </label>
                          <input
                            type="text"
                            value={draft.label}
                            onChange={(e) => updateDraft(draft.draftId, { label: e.target.value })}
                            placeholder="500g Pack"
                            className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
                          />
                        </div>

                        <div className="col-span-1">
                          <label className="block text-xs font-medium text-slate-700">Weight</label>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={draft.weightValue}
                            onChange={(e) =>
                              handleWeightChange(draft.draftId, e.target.value, draft.weightUnit)
                            }
                            className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
                          />
                        </div>

                        <div className="col-span-1">
                          <label className="block text-xs font-medium text-slate-700">Unit</label>
                          <select
                            value={draft.weightUnit}
                            onChange={(e) =>
                              handleWeightChange(
                                draft.draftId,
                                draft.weightValue,
                                e.target.value as BaseUnit
                              )
                            }
                            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
                          >
                            {BASE_UNITS.map((u) => (
                              <option key={u.value} value={u.value}>
                                {u.value}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="col-span-2">
                          <label className="block text-xs font-medium text-slate-700">
                            {isTaxInclusive ? 'MRP with GST (₹)' : 'Price before GST (₹)'}
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={draft.priceRupees}
                            onChange={(e) =>
                              updateDraft(draft.draftId, { priceRupees: e.target.value })
                            }
                            placeholder="145"
                            className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
                          />
                          {gst && (
                            <p className="mt-1 text-xs tabular-nums text-slate-600">
                              {isTaxInclusive
                                ? `${formatRupees(gst.taxable)} + ${formatRupees(gst.gst)} GST`
                                : `Customer pays ${formatRupees(gst.total)}`}
                            </p>
                          )}
                        </div>

                        <div className="col-span-2">
                          <label className="block text-xs font-medium text-slate-700">
                            Buying Price with GST (₹)
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={draft.costRupees}
                              onChange={(e) =>
                                updateDraft(draft.draftId, { costRupees: e.target.value })
                              }
                              placeholder="Optional"
                              className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-sm font-normal tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
                            />
                          </label>
                          <p
                            className={`mt-1 text-xs tabular-nums ${
                              !earned
                                ? 'text-slate-600'
                                : earned.profit < 0
                                  ? 'text-red-700'
                                  : 'text-emerald-700'
                            }`}
                          >
                            {earned
                              ? `${earned.profit < 0 ? 'Loss' : 'Profit'} ${formatRupees(Math.abs(earned.profit))} on each (${Math.abs(marginOf(earned) ?? 0).toFixed(0)}%)`
                              : 'What you pay. Only you can see it.'}
                          </p>
                        </div>

                        <div className="col-span-1">
                          <label className="block text-xs font-medium text-slate-700">Stock</label>
                          <input
                            type="number"
                            min="0"
                            value={draft.initialStock}
                            onChange={(e) =>
                              updateDraft(draft.draftId, { initialStock: e.target.value })
                            }
                            className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
                          />
                        </div>

                        <div className="col-span-1">
                          <label className="block text-xs font-medium text-slate-700">Alert ≤</label>
                          <input
                            type="number"
                            min="0"
                            value={draft.lowStockThreshold}
                            onChange={(e) =>
                              updateDraft(draft.draftId, { lowStockThreshold: e.target.value })
                            }
                            className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
                          />
                        </div>

                        <div className="col-span-2">
                          <label className="block text-xs font-medium text-slate-700">SKU</label>
                          <input
                            type="text"
                            value={draft.sku}
                            onChange={(e) =>
                              updateDraft(draft.draftId, {
                                sku: e.target.value.toUpperCase(),
                                skuManuallyEdited: true,
                              })
                            }
                            className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs uppercase text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
                          />
                        </div>

                        <div className="col-span-2">
                          <div className="flex items-center justify-between">
                            <label className="block text-xs font-medium text-slate-700">
                              Barcode Value
                            </label>
                            <div className="inline-flex rounded border border-slate-200 bg-slate-100 p-0.5">
                              {(['EAN13', 'CODE128'] as const).map((fmt) => (
                                <button
                                  key={fmt}
                                  type="button"
                                  onClick={() => handleFormatToggle(draft.draftId, fmt)}
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap ${
                                    draft.barcodeFormat === fmt
                                      ? 'bg-white text-slate-900 shadow-xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  {fmt === 'EAN13' ? 'EAN-13' : 'Code128'}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div className="mt-1 flex items-center gap-1.5">
                            <input
                              type="text"
                              value={draft.barcodeValue}
                              placeholder={isBranded ? 'Scan or type it' : undefined}
                              onChange={(e) =>
                                updateDraft(draft.draftId, { barcodeValue: e.target.value })
                              }
                              className={`w-full rounded-md border px-2.5 py-2 font-mono text-xs tabular-nums text-slate-900 focus:outline-none focus:ring-2 ${
                                showBarcodeErr
                                  ? 'border-red-400 focus:border-red-500 focus:ring-red-500/15'
                                  : 'border-slate-300 focus:border-emerald-600 focus:ring-emerald-600/15'
                              }`}
                            />
                            {!isBranded && (<button
                              type="button"
                              onClick={() => handleRegenerateBarcode(draft.draftId)}
                              className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-emerald-700"
                              title="Regenerate barcode"
                              aria-label="Regenerate barcode"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                            </button>)}
                          </div>
                          {shopType === 'manufacturer' && (
                            <p className="mt-1 text-xs text-slate-600">
                              Have a GS1 barcode (890…)? Type it here instead.
                            </p>
                          )}
                        </div>

                        <div className="col-span-2">
                          <label
                            htmlFor={`${draft.draftId}-pack`}
                            className="block text-xs font-medium text-slate-700"
                          >
                            Units inside
                          </label>
                          <input
                            id={`${draft.draftId}-pack`}
                            type="number"
                            min="1"
                            value={draft.packQuantity}
                            onChange={(e) =>
                              updateDraft(draft.draftId, { packQuantity: e.target.value })
                            }
                            className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
                          />
                          <p className="mt-1 text-xs text-slate-600">
                            1 for a single pack, 50 for a box of 50.
                          </p>
                        </div>

                        <div className="col-span-2">
                          <label
                            htmlFor={`${draft.draftId}-carton`}
                            className="block text-xs font-medium text-slate-700"
                          >
                            Carton barcode
                          </label>
                          <div className="mt-1 flex items-center gap-1.5">
                            <input
                              id={`${draft.draftId}-carton`}
                              type="text"
                              inputMode="numeric"
                              autoComplete="off"
                              maxLength={14}
                              placeholder="Optional"
                              value={draft.cartonBarcode}
                              onChange={(e) =>
                                updateDraft(draft.draftId, {
                                  cartonBarcode: e.target.value.replace(/\D/g, ''),
                                })
                              }
                              className="w-full min-w-0 rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
                            />
                            {!isBranded && validateEan13(draft.barcodeValue) && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateDraft(draft.draftId, {
                                    cartonBarcode: cartonBarcodeFor(draft.barcodeValue.trim()),
                                    cartonQuantity: draft.cartonQuantity || '24',
                                  })
                                }
                                className="h-[34px] shrink-0 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-emerald-700"
                              >
                                Make code
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="col-span-1">
                          <label
                            htmlFor={`${draft.draftId}-inside`}
                            className="block whitespace-nowrap text-xs font-medium text-slate-700"
                          >
                            In a carton
                          </label>
                          <input
                            id={`${draft.draftId}-inside`}
                            type="number"
                            min="2"
                            placeholder="24"
                            value={draft.cartonQuantity}
                            onChange={(e) =>
                              updateDraft(draft.draftId, { cartonQuantity: e.target.value })
                            }
                            className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
                          />
                        </div>

                        <div className="col-span-1">
                          <label
                            htmlFor={`${draft.draftId}-days`}
                            className="block whitespace-nowrap text-xs font-medium text-slate-700"
                          >
                            Good for days
                          </label>
                          <input
                            id={`${draft.draftId}-days`}
                            type="number"
                            min="1"
                            placeholder="180"
                            value={draft.shelfLifeDays}
                            onChange={(e) =>
                              updateDraft(draft.draftId, { shelfLifeDays: e.target.value })
                            }
                            className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
                          />
                        </div>

                        {shopType !== 'retailer' && (
                          <div className="col-span-2 sm:col-span-6">
                            <p className="mb-1.5 text-xs font-medium text-slate-700">
                              Bulk price with GST{' '}
                              <span className="font-normal text-slate-500">
                                (optional, for online orders)
                              </span>
                            </p>
                            <BulkTierFields
                              name={`variant ${index + 1}`}
                              drafts={draft.bulkTiers}
                              unit={tierUnitOf(draft)}
                              usual={gst?.total ?? 0}
                              onChange={(bulkTiers) => updateDraft(draft.draftId, { bulkTiers })}
                            />
                          </div>
                        )}
                      </div>

                      {/* Right inline SVG barcode preview */}
                      <div className="lg:col-span-3 flex flex-col justify-center">
                        <span className="block text-xs font-medium text-slate-700 mb-1">
                          Live Preview
                        </span>
                        <BarcodeLabel
                          mode="compact"
                          barcodeValue={draft.barcodeValue}
                          barcodeFormat={draft.barcodeFormat}
                        />
                      </div>
                    </div>

                    {(submitAttempted || showBarcodeErr) && errs.length > 0 && (
                      <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50/70 px-3 py-2 text-xs text-red-700">
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                        <span>{errs.join(' ')}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={handleResetForm}
            className="rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Clear Form
          </button>
          <button
            type="submit"
            disabled={saving}
            className="disabled:opacity-60 inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
          >
            {saving ? 'Saving…' : 'Save Product & Variants'}
          </button>
        </div>
      </form>
    </div>
  );
};
