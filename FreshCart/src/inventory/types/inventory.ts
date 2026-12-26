export type BaseUnit = 'g' | 'kg' | 'lb' | 'oz' | 'ml' | 'l' | 'unit';

export type BarcodeFormat = 'EAN13' | 'CODE128';

export type TransactionReason =
  | 'SALE'
  | 'RESTOCK'
  | 'ADJUSTMENT'
  | 'RETURN'
  | 'DAMAGE';

export type ProductCategory =
  | 'Grains & Pulses'
  | 'Fresh Vegetables'
  | 'Oils & Spices'
  | 'Dairy';

export const PRODUCT_CATEGORIES: ProductCategory[] = [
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

export interface Product {
  id: string;
  org_id: string;
  name: string;
  description: string;
  category: ProductCategory;
  base_unit: BaseUnit;
  is_active: boolean;
  created_at: string;
  image_url?: string;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  sku: string;
  label: string;
  weight_value: number;
  weight_unit: BaseUnit;
  price_rupees: number;
  stock_quantity: number;
  low_stock_threshold: number;
  barcode_value: string;
  barcode_format: BarcodeFormat;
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

export type ActiveTab = 'inventory' | 'create' | 'billing' | 'orders' | 'audit';

export interface BillItem {
  variantId: string;
  quantity: number;
}

/** The shop's open bill, shared by all its devices. */
export interface OpenBill {
  /** True once the customer step is done. */
  isStarted: boolean;
  customerName: string;
  customerPhone: string;
  phoneConnected: boolean;
  items: BillItem[];
}

/** A completed bill. */
export interface Sale {
  id: string;
  customer_name: string | null;
  customer_phone: string | null;
  items: { variant_id: string; name: string; label: string; price: number; quantity: number }[];
  total_rupees: number;
  created_at: string;
}

export interface StockMutationResult {
  ok: boolean;
  /** Set when ok is false. */
  message?: string;
  /** The saved item; set when ok is true. */
  variant?: ProductVariant;
}

export type StockStatus = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';

export interface PrintableLabelItem {
  productName: string;
  variant: ProductVariant;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  description?: string;
}
