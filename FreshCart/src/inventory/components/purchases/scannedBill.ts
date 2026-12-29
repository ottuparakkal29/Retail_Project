import { createProduct } from '../../api';
import { BarcodeDetails, SharedBill } from '../../purchasesApi';
import { BarcodeFormat, BaseUnit, HsnCode, Product, ProductVariant } from '../../types/inventory';
import {
  findByBarcode,
  findByCarton,
  generateEan13,
  generateSku,
  isGtin,
  isOwnBarcode,
  validateBarcode,
} from '../../utils/barcode';
import { createId } from '../../utils/format';
import { round } from '../../utils/gst';
import { sizeIn } from '../../utils/purchase';
import { DraftLine, emptyDraft, NewItem, PurchaseDraft, ScannedItem } from './draft';

const LOW_STOCK = 5;
export const MAX_NAME = 100;

/** For a box: empty instead of 0. */
const money = (amount: number) => String(round(amount) || '');

/** A line as one with the price of a single pack, or of 1 kg. */
function inPacks({ cartonSize, isTotal, boxId: _, ...line }: DraftLine): DraftLine {
  const shared = (by: number) => ({
    price: money(Number(line.price) / by),
    discount: money(Number(line.discount ?? 0) / by),
  });
  if (isTotal) {
    const all = Number(line.quantity);
    return { ...line, ...(all > 0 ? shared(all) : { price: '', discount: '' }) };
  }
  const size = sizeIn({ cartonSize });
  if (!(size > 1)) return line;
  return {
    ...line,
    quantity: String(Number(line.quantity) * size || ''),
    ...shared(size),
  };
}

/** Two items of a bill can be the same item in this shop; then their prices are averaged. */
export function putLine(
  lines: DraftLine[],
  variantId: string,
  quantity: number,
  price: number,
  scanned: ScannedItem[],
  /** The quantity and price are of cartons with this many packs. */
  cartonSize = 1,
  /** The price is for the whole quantity together. */
  isTotal = false,
  /** What is taken off the price. */
  discount = 0
): DraftLine[] {
  const inCartons = cartonSize > 1 ? { cartonSize: String(cartonSize) } : {};
  const before = lines.find((line) => line.variantId === variantId);
  if (!before)
    return [
      ...lines,
      {
        variantId,
        quantity: String(quantity || ''),
        price: String(price || ''),
        ...(discount > 0 && { discount: String(discount) }),
        ...inCartons,
        ...(isTotal && { isTotal }),
        scanned,
      },
    ];
  if (sizeIn(before) !== cartonSize) {
    // One of them counts cartons and the other packs, so both become packs.
    const packs = inPacks(before);
    return putLine(
      lines.map((line) => (line === before ? packs : line)),
      variantId,
      quantity * cartonSize,
      round(price / cartonSize),
      scanned,
      1,
      false,
      round(discount / cartonSize)
    );
  }
  const all = Number(before.quantity) + quantity;
  const bothTotal = isTotal && !!before.isTotal;
  if (price > 0 && !bothTotal && (isTotal || before.isTotal))
    return putLine(
      lines.map((line) => (line === before ? inPacks(before) : line)),
      variantId,
      quantity,
      isTotal ? round(price / quantity) : price,
      scanned,
      1,
      false,
      isTotal ? round(discount / quantity) : discount
    );
  // An item added by hand may have no price yet.
  const mix = (was: number, added: number) =>
    bothTotal
      ? round(was + added)
      : !(Number(before.price) > 0)
        ? added
        : price > 0 && all > 0
          ? round((Number(before.quantity) * was + quantity * added) / all)
          : was;
  return lines.map((line) =>
    line === before
      ? {
          ...line,
          quantity: String(all || ''),
          price: money(mix(Number(before.price), price)),
          discount: money(mix(Number(before.discount ?? 0), discount)),
          scanned: [...(line.scanned ?? []), ...scanned],
        }
      : line
  );
}

/** Keeps a date when an item moves to another line. A line that has one keeps its own. */
export const withExpiry = (lines: DraftLine[], variantId: string, expiresOn?: string) =>
  expiresOn
    ? lines.map((line) =>
        line.variantId === variantId && !line.expiresOn ? { ...line, expiresOn } : line
      )
    : lines;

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
    const chosen = variants.find((variant) => variant.id === item.variant_id);
    const sameCode = item.barcode ? findByBarcode(variants, item.barcode) : undefined;
    // The seller's carton is the carton of one of the shop's own packs.
    const inside = item.barcode ? findByCarton(variants, item.barcode) : undefined;
    const own = chosen ?? sameCode ?? inside;
    const standard = Math.max(item.standard_price ?? 0, item.price);
    const discount = round(standard - item.price);
    if (own) {
      const isCarton = own !== sameCode && item.pack_quantity > 1 && own.pack_quantity === 1;
      draft.lines = putLine(
        draft.lines,
        own.id,
        item.quantity,
        standard,
        [scanned],
        isCarton ? item.pack_quantity : 1,
        false,
        discount
      );
      continue;
    }
    const barcode = item.barcode ?? generateEan13(barcodes);
    barcodes.add(barcode);
    const isCarton = item.pack_quantity > 1;
    const singleBarcode = isCarton ? generateEan13(barcodes) : undefined;
    if (singleBarcode) barcodes.add(singleBarcode);
    draft.newItems.push({
      ...scanned,
      sellerProductId: item.seller_product_id,
      barcode,
      barcodeFormat: (item.barcode && item.barcode_format) || 'EAN13',
      weightValue: item.weight_value ?? 1,
      weightUnit: item.weight_unit ?? 'unit',
      packQuantity: item.pack_quantity,
      // With the single pack on the same bill as well, it would become a second item like that one.
      asSingles:
        isCarton &&
        !bill.items.some(
          (other) =>
            other.pack_quantity === 1 &&
            !!other.seller_product_id &&
            other.seller_product_id === item.seller_product_id
        ),
      singleBarcode,
      cartonBarcode: item.carton_barcode,
      cartonQuantity: item.carton_quantity,
      shelfLifeDays: item.shelf_life_days,
      isBranded: !!item.barcode,
      isLoose: item.is_loose,
      category: item.category ?? 'General',
      quantity: item.quantity,
      price: standard,
      discount,
      sellingPrice: '',
    });
  }
  return draft;
}

/** For example "500g". */
export const sizeLabel = (size: string, unit: BaseUnit) =>
  unit === 'unit' ? `${size} unit` : `${size}${unit}`;

/** What a new item becomes in the shop, and how its price counts there. */
export function stockItem(item: NewItem) {
  const {
    barcode,
    barcodeFormat,
    label,
    packQuantity,
    cartonBarcode = null,
    cartonQuantity = null,
    isBranded = false,
  } = item;
  const kept = {
    barcode,
    barcodeFormat,
    label: item.typed && packQuantity > 1 ? `Carton of ${packQuantity} × ${label}` : label,
    packQuantity,
    cartonBarcode,
    cartonQuantity,
    isBranded,
    quantity: item.quantity,
    priceFor: item.isTotal ? item.quantity : 1,
  };
  if (!(packQuantity > 1 && item.asSingles)) return kept;
  const single = item.singleBarcode?.trim() || barcode;
  return {
    ...kept,
    barcode: single,
    barcodeFormat: formatOf(single),
    label: sizeLabel(String(item.weightValue), item.weightUnit),
    packQuantity: 1,
    // Scanning the carton then finds the packs inside.
    cartonBarcode: single !== barcode && isGtin(barcode) ? barcode : null,
    cartonQuantity: packQuantity,
    isBranded: isBranded && !isOwnBarcode(single),
    quantity: item.quantity * packQuantity,
    priceFor: packQuantity,
  };
}

const formatOf = (barcode: string): BarcodeFormat =>
  validateBarcode(barcode, 'EAN13').valid ? 'EAN13' : 'CODE128';

/** Barcodes have no spaces and at least four digits; anything else typed is a name. */
export const isBarcode = (text: string) => !/\s/.test(text) && text.replace(/\D/g, '').length >= 4;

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
      barcodeFormat: formatOf(barcode),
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

/** Fills in what another shop calls a scanned item, unless its name was typed already. */
export function fillFromBarcode(
  item: NewItem,
  found: BarcodeDetails,
  hsnCodes: HsnCode[],
  variants: ProductVariant[]
): NewItem {
  if (item.name || !item.typed) return item;
  const hsn = hsnCodes.find((code) => code.hsn_code === found.hsn_code);
  const size = String(found.weight_value);
  const isCarton = found.pack_quantity > 1;
  const isLoose = found.is_loose;
  return {
    ...item,
    name: found.name.slice(0, MAX_NAME),
    category: found.category ?? item.category,
    hsnCode: hsn?.hsn_code ?? null,
    gstRate: hsn?.gst_rate ?? null,
    label: isLoose ? 'Loose, 1 kg' : sizeLabel(size, found.weight_unit),
    weightValue: found.weight_value,
    weightUnit: found.weight_unit,
    shelfLifeDays: found.shelf_life_days,
    ...(isLoose && { isLoose, isTotal: true, isBranded: false }),
    ...(isCarton && {
      packQuantity: found.pack_quantity,
      asSingles: true,
      // The scanned code is the carton's own.
      singleBarcode: generateEan13(
        new Set([...variants.map((v) => v.barcode_value), item.barcode])
      ),
    }),
    typed: {
      ...item.typed,
      size,
      ...(isCarton && { inside: String(found.pack_quantity) }),
    },
  };
}

/** The draft with a new item counted as one the shop has, which can be a pack of its carton. */
export const asOwnItem = (
  draft: PurchaseDraft,
  item: NewItem,
  { id: variantId, pack_quantity: inside }: ProductVariant
): PurchaseDraft => ({
  ...draft,
  requestId: crypto.randomUUID(),
  lines: withExpiry(
    putLine(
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
          ],
      item.asSingles && inside === 1 ? item.packQuantity : 1,
      item.isTotal,
      item.discount
    ),
    variantId,
    item.expiresOn
  ),
  newItems: draft.newItems.filter((other) => other.barcode !== item.barcode),
});

/** Moves the new items that are in the shop by now to the purchase's lines. */
export const withCreatedItems = (draft: PurchaseDraft, variants: ProductVariant[]) =>
  draft.newItems.reduce((result, item) => {
    const variant = findByBarcode(variants, stockItem(item).barcode);
    return variant ? asOwnItem(result, item, variant) : result;
  }, draft);

/** The pack that a carton of the shop holds, when the shop sells that one too. */
function packInside(box: ProductVariant, variants: ProductVariant[]) {
  const packs = variants.filter(
    (variant) =>
      variant.product_id === box.product_id && variant.pack_quantity === 1 && !variant.is_loose
  );
  const sameSize = packs.find(
    (pack) => pack.weight_value === box.weight_value && pack.weight_unit === box.weight_unit
  );
  return sameSize ?? (packs.length === 1 ? packs[0] : undefined);
}

/** Puts a carton's line into stock as single packs. The typed quantity and price stay. */
export function lineAsSingles(
  draft: PurchaseDraft,
  line: DraftLine,
  box: ProductVariant,
  product: Product,
  variants: ProductVariant[]
): Partial<PurchaseDraft> {
  const { quantity, price, discount = '', expiresOn, scanned = [] } = line;
  const others = draft.lines.filter((other) => other !== line);
  const pack = packInside(box, variants);
  if (pack) {
    const isAlone = !others.some(({ variantId }) => variantId === pack.id);
    const lines = withExpiry(
      putLine(
        others,
        pack.id,
        Number(quantity),
        Number(price),
        scanned,
        box.pack_quantity,
        false,
        Number(discount)
      ),
      pack.id,
      expiresOn
    );
    return {
      lines: isAlone
        ? lines.map((other) => (other.variantId === pack.id ? { ...other, boxId: box.id } : other))
        : lines,
    };
  }
  const taken = [...variants.map((v) => v.barcode_value), ...draft.newItems.map((i) => i.barcode)];
  const size = String(box.weight_value);
  return {
    lines: others,
    newItems: [
      ...draft.newItems,
      {
        sellerVariantId: null,
        sellerProductId: null,
        name: product.name,
        label: sizeLabel(size, box.weight_unit),
        gstRate: product.gst_rate,
        hsnCode: product.hsn_code,
        barcode: generateEan13(new Set(taken)),
        barcodeFormat: 'EAN13',
        weightValue: box.weight_value,
        weightUnit: box.weight_unit,
        packQuantity: box.pack_quantity,
        asSingles: true,
        boxId: box.id,
        category: product.category,
        quantity: Number(quantity),
        price: Number(price),
        discount: Number(discount),
        expiresOn,
        sellingPrice: '',
        typed: { size, quantity, price, discount, inside: String(box.pack_quantity) },
      },
    ],
  };
}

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
      packs.map((item) => {
        const pack = { ...item, ...stockItem(item) };
        // One code cannot be on two items' cartons.
        const code = pack.cartonBarcode ?? '';
        const isFree = code && !findByCarton(variants, code) && !findByBarcode(variants, code);
        return {
          id: createId('var'),
          product_id: product.id,
          sku: generateSku(pack.name, pack.weightValue, pack.weightUnit),
          label: pack.label,
          weight_value: pack.weightValue,
          weight_unit: pack.weightUnit,
          // Loose goods get their price in Repacking; until then they are not sold.
          price_rupees: pack.isLoose ? 0 : Number(pack.sellingPrice),
          base_price_rupees: null,
          cost_rupees: null,
          pack_quantity: pack.packQuantity,
          carton_barcode: isFree ? code : null,
          carton_quantity: pack.cartonQuantity,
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
