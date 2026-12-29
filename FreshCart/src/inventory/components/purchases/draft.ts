import { BarcodeFormat, BaseUnit } from '../../types/inventory';

export interface DraftLine {
  variantId: string;
  // As typed.
  quantity: string;
  /** The supplier's usual price. */
  price: string;
  /** What the supplier takes off that price. Missing or empty when there is none. */
  discount?: string;
  /**
   * As typed: how many packs are in a carton. The quantity and price are then of cartons, while
   * the packs go into stock one by one. Missing when they are of single packs.
   */
  cartonSize?: string;
  /** The price is for the whole quantity together, as for 100 kg of loose goods. */
  isTotal?: boolean;
  /** The shop's own carton item, when its line was changed to single packs. */
  boxId?: string;
  /** Without a time. Empty or missing when it is not known. */
  expiresOn?: string;
  /** The items of a scanned bill that are in this line. */
  scanned?: ScannedItem[];
}

/** An item of a scanned bill. */
export interface ScannedItem {
  sellerVariantId: string | null;
  name: string;
  label: string;
  gstRate: number | null;
  hsnCode: string | null;
}

/** A bought item that the shop does not have yet: from a scanned bill, or added by hand. */
export interface NewItem extends ScannedItem {
  sellerProductId: string | null;
  /** Always there, so that saving again after a problem finds what was already created. */
  barcode: string;
  barcodeFormat: BarcodeFormat;
  weightValue: number;
  weightUnit: BaseUnit;
  /** Units inside, when it is a carton. */
  packQuantity: number;
  /** The carton goes into stock as single packs; quantity and price stay those of cartons. */
  asSingles?: boolean;
  /** The barcode of a single pack, when `barcode` is the carton's own. */
  singleBarcode?: string;
  /** The shop's own carton item that this line was before. */
  boxId?: string;
  /** The seller's carton of it. Missing when there is none. */
  cartonBarcode?: string | null;
  cartonQuantity?: number | null;
  shelfLifeDays?: number | null;
  /** A factory's item in its own packing. */
  isBranded?: boolean;
  /** Bought loose and counted in kg. */
  isLoose?: boolean;
  category: string;
  quantity: number;
  /** The supplier's usual price of one. GST is included as in the rest of the purchase. */
  price: number;
  /** What the supplier takes off that price. */
  discount?: number;
  /** The price is for the whole quantity together. */
  isTotal?: boolean;
  expiresOn?: string;
  /** As typed. */
  sellingPrice: string;
  /** Only for an item added by hand: its boxes as typed. */
  typed?: { size: string; quantity: string; price: string; discount?: string; inside?: string };
}

export interface PurchaseDraft {
  /** New after every change, and the same when a failed save is tried again. */
  requestId: string;
  supplierName: string;
  supplierPhone: string;
  supplierGstin: string;
  billNumber: string;
  billDate: string;
  pricesWithGst: boolean;
  isPaid: boolean;
  lines: DraftLine[];
  newItems: NewItem[];
  /** Shown above the items when they came from a scanned bill. */
  scannedBill: { seller: string; number: string; itemCount: number; total: number } | null;
}

/** The day on this device, e.g. 2026-12-28. */
export const today = () => new Date().toLocaleDateString('en-CA');

export const emptyDraft = (pricesWithGst = true): PurchaseDraft => ({
  requestId: crypto.randomUUID(),
  supplierName: '',
  supplierPhone: '',
  supplierGstin: '',
  billNumber: '',
  billDate: today(),
  pricesWithGst,
  isPaid: true,
  lines: [],
  newItems: [],
  scannedBill: null,
});

const storageKey = (shopId: string) => `fc-purchase-draft-${shopId}`;

// A long bill must survive a look at another page, for example to create a missing product.
export function readDraft(shopId: string): PurchaseDraft {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(shopId)) ?? 'null');
    if (Array.isArray(saved?.lines)) return { ...emptyDraft(), ...saved };
  } catch {
    // Starts empty.
  }
  return emptyDraft();
}

export function keepDraft(shopId: string, draft: PurchaseDraft) {
  try {
    localStorage.setItem(storageKey(shopId), JSON.stringify(draft));
  } catch {
    // Still works, but is lost when the page is left.
  }
}
