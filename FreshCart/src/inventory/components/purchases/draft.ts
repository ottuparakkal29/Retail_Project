export interface DraftLine {
  variantId: string;
  // As typed.
  quantity: string;
  price: string;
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
