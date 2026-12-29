import { BarcodeFormat, BaseUnit } from '../../types/inventory';

export interface DraftLine {
  variantId: string;
  // As typed.
  quantity: string;
  price: string;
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
  packQuantity: number;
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
  /** What the shop paid for one. GST is included as in the rest of the purchase. */
  price: number;
  /** As typed. */
  sellingPrice: string;
  /** Only for an item added by hand: its boxes as typed. */
  typed?: { size: string; quantity: string; price: string };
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
