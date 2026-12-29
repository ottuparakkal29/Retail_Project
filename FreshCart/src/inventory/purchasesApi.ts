import { supabase } from '@/lib/supabase';

import { fetchAll, StockChange } from './api';
import { BarcodeFormat, BaseUnit } from './types/inventory';

export interface Supplier {
  id: string;
  name: string;
  phone: string | null;
  gstin: string | null;
}

export interface PurchaseItem {
  variant_id: string;
  name: string;
  label: string;
  quantity: number;
  gst_rate: number | null;
  hsn_code: string | null;
  /** The buying price of one, GST included. */
  cost: number;
  gst: number;
  /** GST included. */
  total: number;
  /** It was bought in cartons, or sacks, of this many. */
  price_for?: number;
  is_loose?: boolean;
  /** Without a time. Missing when it was not given. */
  expires_on?: string;
  /** What the supplier took off the usual price, for all of it with GST. */
  discount?: number;
}

export interface Purchase {
  id: string;
  supplier_id: string;
  supplier_name: string;
  bill_number: string | null;
  /** Without a time, e.g. 2026-12-28. */
  bill_date: string;
  items: PurchaseItem[];
  unit_count: number;
  gst_rupees: number;
  total_rupees: number;
  is_paid: boolean;
  cancelled_at: string | null;
}

export interface PurchaseTotals {
  month_count: number;
  month_total: number;
  month_gst: number;
  due_count: number;
  due_total: number;
}

/** A supplier's account with the shop, without cancelled bills. */
export interface SupplierAccount extends Supplier {
  bill_count: number;
  total: number;
  /** Already part of the total. */
  gst: number;
  due_count: number;
  due_total: number;
  last_bill_date: string | null;
}

export interface NewPurchaseData {
  /** The same for every try, so a purchase is saved only once. */
  requestId: string;
  supplierName: string;
  supplierPhone: string;
  supplierGstin: string;
  billNumber: string;
  billDate: string;
  pricesWithGst: boolean;
  /** The quantity is what goes into stock. The price is for one, for `priceFor` together, or for all. */
  items: {
    variantId: string;
    quantity: number;
    price: number;
    /** Taken off that price. */
    discount?: number;
    priceFor?: number;
    isTotal?: boolean;
    expiresOn?: string;
  }[];
  isPaid: boolean;
}

/** An item of a bill scanned from another FreshCart shop. */
export interface SharedBillItem {
  /** Missing on old orders. */
  seller_variant_id: string | null;
  seller_product_id: string | null;
  /** This shop's own item, when it chose one for an earlier bill. */
  variant_id: string | null;
  name: string;
  label: string;
  /** This and the details below are missing when the seller deleted the item. */
  barcode: string | null;
  barcode_format: BarcodeFormat | null;
  weight_value: number | null;
  weight_unit: BaseUnit | null;
  pack_quantity: number;
  /** Missing before the newest SQL file is run. */
  carton_barcode?: string | null;
  carton_quantity?: number | null;
  shelf_life_days?: number | null;
  is_loose?: boolean;
  category: string | null;
  gst_rate: number | null;
  hsn_code: string | null;
  quantity: number;
  /** What was paid for one, with GST and after discounts. */
  price: number;
  /** Before discounts. Missing before the newest SQL file is run. */
  standard_price?: number | null;
}

export interface SharedBill {
  bill_number: string;
  bill_date: string;
  total: number;
  seller_name: string;
  seller_phone: string | null;
  seller_gstin: string | null;
  /** Already among this shop's purchases. */
  is_saved: boolean;
  items: SharedBillItem[];
}

export async function readSharedBill(code: string): Promise<SharedBill> {
  const { data, error } = await supabase.rpc('read_shared_bill', { p_code: code });
  if (error) throw error;
  return data;
}

/** How another approved shop describes the item with a barcode. */
export interface BarcodeDetails {
  name: string;
  category: string | null;
  hsn_code: string | null;
  weight_value: number;
  weight_unit: BaseUnit;
  pack_quantity: number;
  is_loose: boolean;
  shelf_life_days: number | null;
}

export async function lookupBarcode(barcode: string): Promise<BarcodeDetails | null> {
  const { data, error } = await supabase.rpc('lookup_global_barcode', { p_barcode: barcode });
  if (error) throw error;
  return data;
}

/** Remembers which of the shop's items belong to a supplier's items, for the next bill. */
export async function linkPurchaseItems(links: { sellerVariantId: string; variantId: string }[]) {
  const { error } = await supabase.rpc('link_purchase_items', {
    p_links: links.map(({ sellerVariantId, variantId }) => ({
      seller_variant_id: sellerVariantId,
      variant_id: variantId,
    })),
  });
  if (error) throw error;
}

export const PURCHASES_LIMIT = 50;

export const loadSuppliers = (businessId: string) =>
  fetchAll<Supplier>((from, to) =>
    supabase
      .from('suppliers')
      .select('id, name, phone, gstin')
      .eq('business_id', businessId)
      .order('name')
      .order('id')
      .range(from, to)
  );

/** The latest purchases, or the latest that match a supplier or bill number. */
export async function loadPurchases(
  businessId: string,
  search: string,
  dueOnly: boolean
): Promise<Purchase[]> {
  let query = supabase.from('purchases').select('*').eq('business_id', businessId);
  if (dueOnly) query = query.eq('is_paid', false).is('cancelled_at', null);
  // These characters have a meaning of their own in a filter.
  const text = search.replace(/[%_*,()."\\]/g, ' ').trim();
  if (text) query = query.or(`supplier_name.ilike."%${text}%",bill_number.ilike."%${text}%"`);
  const { data, error } = await query
    .order('bill_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(PURCHASES_LIMIT);
  if (error) throw error;
  return data;
}

export async function loadPurchaseTotals(): Promise<PurchaseTotals> {
  const { data, error } = await supabase.rpc('get_purchase_totals');
  if (error) throw error;
  return data;
}

/** The suppliers with the most to pay come first. */
export async function loadSupplierLedger(): Promise<SupplierAccount[]> {
  const { data, error } = await supabase.rpc('get_supplier_ledger');
  if (error) throw error;
  return data;
}

/** Adds the items to the stock and updates their buying prices, or does nothing at all. */
export async function savePurchase(purchase: NewPurchaseData) {
  const { data, error } = await supabase.rpc('save_purchase', {
    p_request_id: purchase.requestId,
    p_supplier_name: purchase.supplierName,
    p_supplier_phone: purchase.supplierPhone,
    p_supplier_gstin: purchase.supplierGstin,
    p_bill_number: purchase.billNumber,
    p_bill_date: purchase.billDate,
    p_prices_with_gst: purchase.pricesWithGst,
    p_items: purchase.items.map(
      ({ variantId, quantity, price, discount = 0, priceFor = 1, isTotal, expiresOn }) => ({
        variant_id: variantId,
        quantity,
        price,
        ...(discount > 0 && { discount }),
        ...(isTotal ? { is_total: true } : priceFor > 1 && { price_for: priceFor }),
        ...(expiresOn && { expires_on: expiresOn }),
      })
    ),
    p_is_paid: purchase.isPaid,
  });
  if (error) throw error;
  return data as { purchase: Purchase; changes: StockChange[] };
}

export async function setPurchasePaid(purchaseId: string, isPaid: boolean) {
  const { error } = await supabase.rpc('set_purchase_paid', {
    p_purchase_id: purchaseId,
    p_is_paid: isPaid,
  });
  if (error) throw error;
}

/** Takes the items out of stock again, or does nothing if some are already sold. */
export async function cancelPurchase(purchaseId: string) {
  const { data, error } = await supabase.rpc('cancel_purchase', { p_purchase_id: purchaseId });
  if (error) throw error;
  return data as StockChange[];
}
