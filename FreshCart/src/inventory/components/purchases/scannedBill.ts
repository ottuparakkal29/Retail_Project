import { createProduct } from '../../api';
import { SharedBill } from '../../purchasesApi';
import { BaseUnit, Product, ProductVariant } from '../../types/inventory';
import {
  findByBarcode,
  findByCarton,
  generateEan13,
  generateSku,
  isOwnBarcode,
  validateBarcode,
} from '../../utils/barcode';
import { createId } from '../../utils/format';
import { round } from '../../utils/gst';
import { DraftLine, emptyDraft, NewItem, PurchaseDraft, ScannedItem } from './draft';

const LOW_STOCK = 5;
export const MAX_NAME = 100;

/** Two items of a bill can be the same item in this shop; then their prices are averaged. */
function putLine(
  lines: DraftLine[],
  variantId: string,
  quantity: number,
  price: number,
  scanned: ScannedItem[]
): DraftLine[] {
  const before = lines.find((line) => line.variantId === variantId);
  if (!before)
    return [
      ...lines,
      { variantId, quantity: String(quantity || ''), price: String(price || ''), scanned },
    ];
  const all = Number(before.quantity) + quantity;
  // An item added by hand may have no price yet.
  const average =
    Number(before.price) > 0 && price > 0 && all > 0
      ? round((Number(before.quantity) * Number(before.price) + quantity * price) / all)
      : Number(before.price) || price;
  return lines.map((line) =>
    line === before
      ? {
          variantId,
          quantity: String(all || ''),
          price: String(average || ''),
          scanned: [...(line.scanned ?? []), ...scanned],
        }
      : line
  );
}

/** A purchase filled in from a supplier's bill. */
export function draftFromBill(bill: SharedBill, variants: ProductVariant[]): PurchaseDraft {
  const draft: PurchaseDraft = {
    ...emptyDraft(true),
    supplierName: bill.seller_name,
    supplierPhone: bill.seller_phone ?? '',
    supplierGstin: bill.seller_gstin ?? '',
    billNumber: bill.bill_number,
    billDate: bill.bill_date,
    scannedBill: {
      seller: bill.seller_name,
      number: bill.bill_number,
      itemCount: bill.items.length,
      total: bill.total,
    },
  };
  const barcodes = new Set(variants.map((variant) => variant.barcode_value));
  for (const item of bill.items) {
    const scanned: ScannedItem = {
      sellerVariantId: item.seller_variant_id,
      name: item.name,
      label: item.label,
      gstRate: item.gst_rate,
      hsnCode: item.hsn_code,
    };
    const own =
      variants.find((variant) => variant.id === item.variant_id) ??
      (item.barcode ? findByBarcode(variants, item.barcode) : undefined);
    if (own) {
      draft.lines = putLine(draft.lines, own.id, item.quantity, item.price, [scanned]);
      continue;
    }
    const barcode = item.barcode ?? generateEan13(barcodes);
    barcodes.add(barcode);
    draft.newItems.push({
      ...scanned,
      sellerProductId: item.seller_product_id,
      barcode,
      barcodeFormat: (item.barcode && item.barcode_format) || 'EAN13',
      weightValue: item.weight_value ?? 1,
      weightUnit: item.weight_unit ?? 'unit',
      packQuantity: item.pack_quantity,
      cartonBarcode: item.carton_barcode,
      cartonQuantity: item.carton_quantity,
      shelfLifeDays: item.shelf_life_days,
      isBranded: !!item.barcode,
      isLoose: item.is_loose,
      category: item.category ?? 'General',
      quantity: item.quantity,
      price: item.price,
      sellingPrice: '',
    });
  }
  return draft;
}

/** For example "500g". */
export const sizeLabel = (size: string, unit: BaseUnit) =>
  unit === 'unit' ? `${size} unit` : `${size}${unit}`;

/** Barcodes have no spaces and at least four digits; anything else typed is a name. */
const isBarcode = (text: string) => !/\s/.test(text) && text.replace(/\D/g, '').length >= 4;

/** Puts an item the shop does not have on the purchase, from its barcode or its name. */
export function addNewItem(
  newItems: NewItem[],
  text: string,
  variants: ProductVariant[]
): NewItem[] {
  if (newItems.some((item) => item.barcode === text)) {
    return newItems.map((item) => {
      if (item.barcode !== text) return item;
      const quantity = Math.min(item.quantity + 1, 99999);
      const typed = item.typed && { ...item.typed, quantity: String(quantity) };
      return { ...item, quantity, typed };
    });
  }
  const scanned = isBarcode(text);
  const barcode = scanned
    ? text
    : generateEan13(
        new Set([...variants.map((v) => v.barcode_value), ...newItems.map((i) => i.barcode)])
      );
  // "Toor Dal 500g" is a name and a size.
  const [, name = text, size = '1', unit = 'unit'] =
    /^(.+?)\s+(\d+(?:\.\d+)?)\s*(kg|g|ml|l|lb|oz)$/i.exec(text) ?? [];
  const weightUnit = unit.toLowerCase() as BaseUnit;
  return [
    ...newItems,
    {
      sellerVariantId: null,
      sellerProductId: null,
      name: scanned ? '' : name.slice(0, MAX_NAME),
      label: sizeLabel(size, weightUnit),
      gstRate: null,
      hsnCode: null,
      barcode,
      barcodeFormat: validateBarcode(barcode, 'EAN13').valid ? 'EAN13' : 'CODE128',
      weightValue: Number(size),
      weightUnit,
      packQuantity: 1,
      isBranded: scanned && !isOwnBarcode(barcode),
      category: 'General',
      quantity: 1,
      price: 0,
      sellingPrice: '',
      typed: { size, quantity: '1', price: '' },
    },
  ];
}

/** The draft with a new item counted as one the shop has. */
export const asOwnItem = (
  draft: PurchaseDraft,
  item: NewItem,
  variantId: string
): PurchaseDraft => ({
  ...draft,
  requestId: crypto.randomUUID(),
  lines: putLine(
    draft.lines,
    variantId,
    item.quantity,
    item.price,
    item.typed
      ? []
      : [
          {
            sellerVariantId: item.sellerVariantId,
            name: item.name,
            label: item.label,
            gstRate: item.gstRate,
            hsnCode: item.hsnCode,
          },
        ]
  ),
  newItems: draft.newItems.filter((other) => other !== item),
});

/** Moves the new items that are in the shop by now to the purchase's lines. */
export const withCreatedItems = (draft: PurchaseDraft, variants: ProductVariant[]) =>
  draft.newItems.reduce((result, item) => {
    const variant = findByBarcode(variants, item.barcode);
    return variant ? asOwnItem(result, item, variant.id) : result;
  }, draft);

/** Creates the new items with no stock; saving the purchase then adds it. */
export async function createNewItems(items: NewItem[], shopId: string, variants: ProductVariant[]) {
  // Sizes of one product stay together.
  const products = new Map<string, NewItem[]>();
  for (const item of items) {
    const key = item.sellerProductId ? `${item.sellerProductId} ${item.hsnCode}` : item.barcode;
    products.set(key, [...(products.get(key) ?? []), item]);
  }
  const now = new Date().toISOString();
  for (const packs of products.values()) {
    const [first] = packs;
    const product: Product = {
      id: createId('prod'),
      org_id: shopId,
      name: first.name.trim(),
      description: '',
      category: first.category,
      base_unit: first.weightUnit,
      hsn_code: first.hsnCode,
      gst_rate: first.gstRate,
      is_tax_inclusive: true,
      is_active: true,
      created_at: now,
    };
    await createProduct(
      product,
      packs.map((pack) => {
        // One code cannot be on two items' cartons.
        const code = pack.cartonBarcode ?? '';
        const hasCarton = code && !findByCarton(variants, code) && !findByBarcode(variants, code);
        return {
          id: createId('var'),
          product_id: product.id,
          sku: generateSku(pack.name, pack.weightValue, pack.weightUnit),
          label: pack.label,
          weight_value: pack.weightValue,
          weight_unit: pack.weightUnit,
          price_rupees: Number(pack.sellingPrice),
          base_price_rupees: null,
          cost_rupees: null,
          pack_quantity: pack.packQuantity,
          carton_barcode: hasCarton ? code : null,
          carton_quantity: hasCarton ? pack.cartonQuantity : null,
          is_branded: pack.isBranded && !pack.isLoose,
          is_loose: pack.isLoose,
          shelf_life_days: pack.shelfLifeDays,
          stock_quantity: 0,
          low_stock_threshold: LOW_STOCK,
          barcode_value: pack.barcode,
          barcode_format: pack.barcodeFormat,
          is_active: true,
          updated_at: now,
        };
      })
    );
  }
}
