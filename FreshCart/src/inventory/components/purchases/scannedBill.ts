import { createProduct } from '../../api';
import { SharedBill } from '../../purchasesApi';
import { Product, ProductVariant } from '../../types/inventory';
import { findByBarcode, generateEan13, generateSku } from '../../utils/barcode';
import { createId } from '../../utils/format';
import { round } from '../../utils/gst';
import { DraftLine, emptyDraft, NewItem, PurchaseDraft, ScannedItem } from './draft';

const LOW_STOCK = 5;

/** Two items of a bill can be the same item in this shop; then their prices are averaged. */
function putLine(
  lines: DraftLine[],
  variantId: string,
  quantity: number,
  price: number,
  item: ScannedItem
): DraftLine[] {
  const before = lines.find((line) => line.variantId === variantId);
  if (!before)
    return [
      ...lines,
      { variantId, quantity: String(quantity), price: String(price), scanned: [item] },
    ];
  const all = Number(before.quantity) + quantity;
  const average = round((Number(before.quantity) * Number(before.price) + quantity * price) / all);
  return lines.map((line) =>
    line === before
      ? {
          variantId,
          quantity: String(all),
          price: String(average),
          scanned: [...(line.scanned ?? []), item],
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
      draft.lines = putLine(draft.lines, own.id, item.quantity, item.price, scanned);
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
      category: item.category ?? 'General',
      quantity: item.quantity,
      price: item.price,
      sellingPrice: '',
    });
  }
  return draft;
}

/** The draft with a new item counted as one the shop has. */
export const asOwnItem = (
  draft: PurchaseDraft,
  item: NewItem,
  variantId: string
): PurchaseDraft => ({
  ...draft,
  requestId: crypto.randomUUID(),
  lines: putLine(draft.lines, variantId, item.quantity, item.price, {
    sellerVariantId: item.sellerVariantId,
    name: item.name,
    label: item.label,
    gstRate: item.gstRate,
    hsnCode: item.hsnCode,
  }),
  newItems: draft.newItems.filter((other) => other !== item),
});

/** Moves the new items that are in the shop by now to the purchase's lines. */
export const withCreatedItems = (draft: PurchaseDraft, variants: ProductVariant[]) =>
  draft.newItems.reduce((result, item) => {
    const variant = findByBarcode(variants, item.barcode);
    return variant ? asOwnItem(result, item, variant.id) : result;
  }, draft);

/** Creates the new items with no stock; saving the purchase then adds it. */
export async function createNewItems(items: NewItem[], shopId: string) {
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
      name: first.name,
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
      packs.map((pack) => ({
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
        stock_quantity: 0,
        low_stock_threshold: LOW_STOCK,
        barcode_value: pack.barcode,
        barcode_format: pack.barcodeFormat,
        is_active: true,
        updated_at: now,
      }))
    );
  }
}
