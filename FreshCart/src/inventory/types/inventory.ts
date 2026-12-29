export type BaseUnit = 'g' | 'kg' | 'lb' | 'oz' | 'ml' | 'l' | 'unit';

export type BarcodeFormat = 'EAN13' | 'CODE128';

export type TransactionReason =
  | 'SALE'
  | 'RESTOCK'
  | 'ADJUSTMENT'
  | 'RETURN'
  | 'DAMAGE';

/** Always offered, next to the categories saved in the database. */
export const DEFAULT_CATEGORIES = [
  'Grains & Pulses',
  'Fresh Vegetables',
  'Oils & Spices',
  'Dairy',
];

export const BASE_UNITS: { value: BaseUnit; label: string }[] = [
  { value: 'g', label: 'Grams (g)' },
  { value: 'kg', label: 'Kilograms (kg)' },
  { value: 'lb', label: 'Pounds (lb)' },
  { value: 'oz', label: 'Ounces (oz)' },
  { value: 'ml', label: 'Milliliters (ml)' },
  { value: 'l', label: 'Liters (l)' },
  { value: 'unit', label: 'Unit / Pack' },
];

/** A row of the tax list shared by all shops. Rates are percent. */
export interface HsnCode {
  hsn_code: string;
  description: string;
  gst_rate: number;
  cgst_rate: number;
  sgst_rate: number;
  igst_rate: number;
}

export interface Product {
  id: string;
  org_id: string;
  name: string;
  description: string;
  category: string;
  base_unit: BaseUnit;
  /** null until the shop sets its GST. */
  hsn_code: string | null;
  /** Percent, from the tax list. */
  gst_rate: number | null;
  /** False when GST is added on top of the shop's price. */
  is_tax_inclusive: boolean;
  is_active: boolean;
  created_at: string;
  image_url?: string;
}

/** From this many on, one costs this much. GST included. */
export interface BulkTier {
  min_qty: number;
  unit_price: number;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  sku: string;
  label: string;
  weight_value: number;
  weight_unit: BaseUnit;
  /** What the customer pays, GST included. */
  price_rupees: number;
  /** The shop's price before GST; null when its price includes GST. */
  base_price_rupees: number | null;
  /** What the shop pays for one, GST included; null when not known. */
  cost_rupees: number | null;
  /** Units inside, e.g. 50 for a box of 50. 1 for a single pack. */
  pack_quantity: number;
  stock_quantity: number;
  low_stock_threshold: number;
  barcode_value: string;
  barcode_format: BarcodeFormat;
  /** On the outside of a carton of this item; missing or null when it has none. */
  carton_barcode?: string | null;
  /** How many of this item a carton holds. */
  carton_quantity?: number | null;
  /** A factory's item in its own packing. A wholesaler cannot change its barcode. */
  is_branded?: boolean;
  /** Counted in kg: one unit of stock is 1 kg. */
  is_loose?: boolean;
  /** The loose item this one is packed from. */
  bulk_variant_id?: string | null;
  /** How long a pack stays good. */
  shelf_life_days?: number | null;
  /** Lower prices for buying many online; null or missing when there are none. */
  bulk_tiers?: BulkTier[] | null;
  is_active: boolean;
  updated_at: string;
}

export interface InventoryTransaction {
  id: string;
  variant_id: string;
  product_name: string;
  variant_label: string;
  change_amount: number;
  reason: TransactionReason;
  previous_stock: number;
  new_stock: number;
  created_at: string;
}

export type ActiveTab = 'inventory' | 'create' | 'purchases' | 'repacking' | 'expenses' | 'billing' | 'credit' | 'cash' | 'orders' | 'returns' | 'delivery' | 'attendance' | 'accounting' | 'analytics' | 'audit' | 'profile';

export interface BillItem {
  variantId: string;
  quantity: number;
  /** Only from a page opened before bills had one discount. In rupees for the line, or percent. */
  discount: number;
  discountIsPercent: boolean;
}

export type PaymentMode = 'cash' | 'upi';
/** 'credit' when nothing was paid at once, or nothing had to be given back. */
export type BillPayment = PaymentMode | 'credit';

/** The shop's open bill, shared by all its devices. */
export interface OpenBill {
  /** True once the customer step is done. */
  isStarted: boolean;
  customerName: string;
  customerPhone: string;
  phoneConnected: boolean;
  /** The number this bill gets when it is saved. */
  nextBillNumber: string;
  /** On the whole bill, in rupees or percent. */
  discount: number;
  discountIsPercent: boolean;
  items: BillItem[];
}

/** A completed bill. */
export interface Sale {
  id: string;
  customer_name: string | null;
  customer_phone: string | null;
  items: {
    variant_id: string;
    name: string;
    label: string;
    price: number;
    quantity: number;
    // Missing on bills from before GST was recorded.
    gst_rate?: number | null;
    hsn_code?: string | null;
    /** The buying price of one on that day. Empty when it was not known. */
    cost?: number | null;
    /** In rupees, for the whole line. Missing on older bills. */
    discount?: number;
  }[];
  unit_count: number;
  total_rupees: number;
  // Empty on bills from before these were saved.
  bill_number?: string | null;
  payment_method?: BillPayment | null;
  /** The part that was not paid at once. */
  credit_rupees?: number | null;
  /** What the customer handed over, when it was typed in. */
  cash_received?: number | null;
  /** Already part of total_rupees. */
  round_off?: number | null;
  /** In rupees, on the whole bill. Each item's discount is its share of it. */
  bill_discount?: number | null;
  /** Empty when it was given in rupees. */
  bill_discount_percent?: number | null;
  created_at: string;
  /** Missing on a bill that was just made. */
  refunds?: Refund[];
}

/** Money given back for items of a bill. */
export interface Refund {
  id: string;
  /** The credit note number. */
  refund_number: string;
  items: {
    variant_id: string;
    name: string;
    label: string;
    quantity: number;
    price: number;
    /** What the customer had paid for these, after discounts. */
    amount: number;
    gst_rate?: number | null;
    hsn_code?: string | null;
    cost?: number | null;
  }[];
  unit_count: number;
  amount_rupees: number;
  /** Already part of amount_rupees. */
  round_off: number;
  /** Delivery and handling of an online order. Already part of amount_rupees. */
  charges_rupees?: number;
  payment_method: BillPayment;
  /** The part that came off what the customer owed, instead of being given back. */
  credit_rupees?: number | null;
  /** False when the items were damaged. */
  is_restocked: boolean;
  reason: string | null;
  created_at: string;
}

/** All the shop's bills added up, less the refunds. */
export interface SavedBillTotals {
  count: number;
  total: number;
  upi_count: number;
  upi: number;
  cash_count: number;
  cash: number;
  refunded?: number;
  /** Sold on credit, less what refunds took off it. */
  credit?: number;
  credit_count?: number;
  /** Bills with nothing paid at once. */
  unpaid_count?: number;
}

/** For the top of a receipt. */
export interface ShopReceiptDetails {
  gstin: string | null;
  address: string | null;
  district: string | null;
}

export interface StockMutationResult {
  ok: boolean;
  /** Set when ok is false. */
  message?: string;
  /** The saved item; set when ok is true. */
  variant?: ProductVariant;
}

export type StockStatus = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';

/** What the law wants on a packed item, besides its name, weight and price. */
export interface PackDetails {
  batchNumber: string;
  /** Without a time, e.g. 2026-12-29. */
  packedOn: string;
  /** Empty when there is none. */
  expiresOn: string;
  /** Empty when the shop has not saved it. */
  fssai: string;
}

export interface PrintableLabelItem {
  productName: string;
  variant: ProductVariant;
  /** How many stickers; the shop chooses when it is missing. */
  copies?: number;
  /** From a repacked lot, so already saved. */
  pack?: Omit<PackDetails, 'fssai'>;
  /** Added while printing. */
  details?: PackDetails;
  /** The sticker for the outside of a carton. */
  isCarton?: boolean;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  description?: string;
}
