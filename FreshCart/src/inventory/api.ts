import { supabase } from '@/lib/supabase';

import { ExpiryLot, loadExpiryLots } from './expiryApi';
import {
  BillItem,
  BulkTier,
  HsnCode,
  InventoryTransaction,
  OpenBill,
  BillPayment,
  PaymentMode,
  Product,
  ProductVariant,
  Refund,
  Sale,
  SavedBillTotals,
  ShopReceiptDetails,
  TransactionReason,
} from './types/inventory';

export interface InventoryData {
  products: Product[];
  variants: ProductVariant[];
  transactions: InventoryTransaction[];
  hsnCodes: HsnCode[];
  /** The expiry dates of what is in stock. */
  expiryLots: ExpiryLot[];
}

export type ShopType = 'manufacturer' | 'wholesaler' | 'retailer';

export interface Shop {
  id: string;
  name: string;
  type: ShopType;
}

const PAGE_SIZE = 1000;
const HISTORY_LIMIT = 500;
export const SAVED_BILLS_LIMIT = 50;
const IMAGE_BUCKET = 'product-images';

type PageResult = { data: unknown[] | null; error: unknown };

// Supabase returns at most 1000 rows per request, so read page by page.
export async function fetchAll<T>(getPage: (from: number, to: number) => PromiseLike<PageResult>) {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await getPage(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

/** The signed-in user's shop, or null when the account is not a business. */
export async function loadShop(userId: string): Promise<Shop | null> {
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('id, role')
    .eq('auth_user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!profile || profile.role !== 'business') return null;

  const { data: business, error: businessError } = await supabase
    .from('business_profiles')
    .select('id, business_name, business_type')
    .eq('user_id', profile.id)
    .maybeSingle();
  if (businessError) throw businessError;
  if (!business) return null;
  const type = business.business_type?.trim().toLowerCase();
  return {
    id: business.id,
    name: business.business_name,
    // A distributor's shop works like a wholesaler's.
    type:
      type === 'distributor'
        ? 'wholesaler'
        : type === 'manufacturer' || type === 'wholesaler'
          ? type
          : 'retailer',
  };
}

interface ProductRow {
  id: string;
  business_id: string;
  name: string;
  description: string | null;
  unit: string | null;
  image_path: string | null;
  is_active: boolean;
  created_at: string;
  hsn_code?: string | null;
  is_tax_inclusive?: boolean;
  categories: { name: string } | null;
}

const imageUrl = (path: string) =>
  supabase.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl;

function toProduct(row: ProductRow, hsnCodes: HsnCode[]): Product {
  return {
    id: row.id,
    org_id: row.business_id,
    name: row.name,
    description: row.description ?? '',
    category: row.categories?.name ?? 'Uncategorised',
    base_unit: (row.unit ?? 'unit') as Product['base_unit'],
    hsn_code: row.hsn_code ?? null,
    gst_rate: hsnCodes.find((item) => item.hsn_code === row.hsn_code)?.gst_rate ?? null,
    is_tax_inclusive: row.is_tax_inclusive ?? true,
    is_active: row.is_active,
    created_at: row.created_at,
    image_url: row.image_path ? imageUrl(row.image_path) : undefined,
  };
}

async function loadHsnCodes(): Promise<HsnCode[]> {
  const { data, error } = await supabase
    .from('hsn_master')
    .select('hsn_code, description, gst_rate, cgst_rate, sgst_rate, igst_rate')
    .order('hsn_code');
  // The page still loads before the table is added.
  if (error?.code === 'PGRST205') return [];
  if (error) throw error;
  return data;
}

export async function loadInventory(businessId: string): Promise<InventoryData> {
  const [products, variants, history, hsnCodes, expiryLots] = await Promise.all([
    fetchAll<ProductRow>((from, to) =>
      supabase
        .from('products')
        // Everything, so the page still loads before the GST columns are added.
        .select('*, categories(name)')
        .eq('business_id', businessId)
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, to)
    ),
    fetchAll<ProductVariant>((from, to) =>
      supabase
        .from('product_variants')
        .select('*')
        .eq('business_id', businessId)
        .eq('is_active', true)
        .order('created_at')
        .order('id')
        .range(from, to)
    ),
    supabase
      .from('inventory_transactions')
      .select('*')
      .eq('business_id', businessId)
      .order('created_at', { ascending: false })
      .limit(HISTORY_LIMIT),
    loadHsnCodes(),
    loadExpiryLots(businessId),
  ]);
  if (history.error) throw history.error;

  return {
    products: products.map((row) => toProduct(row, hsnCodes)),
    variants,
    hsnCodes,
    expiryLots,
    transactions: (history.data ?? []) as InventoryTransaction[],
  };
}

export async function adjustStock(variantId: string, delta: number, reason: TransactionReason) {
  const { data, error } = await supabase.rpc('adjust_variant_stock', {
    p_variant_id: variantId,
    p_delta: delta,
    p_reason: reason,
  });
  if (error) throw error;
  return data as StockChange;
}

/** Sets the stock to a counted number. The transaction is null when it was already that. */
export async function setStock(variantId: string, quantity: number) {
  const { data, error } = await supabase.rpc('set_variant_stock', {
    p_variant_id: variantId,
    p_quantity: quantity,
  });
  if (error) throw error;
  return data as { variant: ProductVariant; transaction: InventoryTransaction | null };
}

/** Before GST when the product's GST is added on top; otherwise what the customer pays. */
export async function setPrice(variantId: string, price: number) {
  const { data, error } = await supabase.rpc('set_variant_price', {
    p_variant_id: variantId,
    p_price: price,
  });
  if (error) throw error;
  return data as ProductVariant;
}

/** What the shop pays for one, GST included. 0 removes it. */
export async function setCost(variantId: string, cost: number) {
  const { data, error } = await supabase.rpc('set_variant_cost', {
    p_variant_id: variantId,
    p_cost: cost,
  });
  if (error) throw error;
  return data as ProductVariant;
}

/** Replaces the bulk prices of an item. None removes them. */
export async function setBulkTiers(variantId: string, tiers: BulkTier[]) {
  const { data, error } = await supabase.rpc('set_bulk_tiers', {
    p_variant_id: variantId,
    p_tiers: tiers,
  });
  if (error) throw error;
  return data as ProductVariant;
}

export interface VariantCodes {
  barcode: string;
  /** Empty for an item without a carton; then its quantity is null. */
  cartonBarcode: string;
  cartonQuantity: number | null;
  shelfLifeDays: number | null;
}

export async function setVariantCodes(variantId: string, codes: VariantCodes) {
  const { data, error } = await supabase.rpc('set_variant_codes', {
    p_variant_id: variantId,
    p_barcode: codes.barcode,
    p_carton_barcode: codes.cartonBarcode,
    p_carton_quantity: codes.cartonQuantity,
    p_shelf_life_days: codes.shelfLifeDays,
  });
  if (error) throw error;
  return data as ProductVariant;
}

export async function setProductGst(productId: string, hsnCode: string, isTaxInclusive: boolean) {
  const { error } = await supabase.rpc('set_product_gst', {
    p_product_id: productId,
    p_hsn_code: hsnCode,
    p_is_tax_inclusive: isTaxInclusive,
  });
  if (error) throw error;
}

/** Opens one box from stock into single units. */
export async function openCarton(cartonId: string, unitId: string) {
  const { data, error } = await supabase.rpc('open_carton', {
    p_carton_id: cartonId,
    p_unit_id: unitId,
  });
  if (error) throw error;
  return data as StockChange[];
}

/** The shop's GST number, or null when it has none saved. */
export async function loadGstin(): Promise<string | null> {
  const { data, error } = await supabase.rpc('get_shop_gstin');
  if (error) throw error;
  return data;
}

export interface StockChange {
  variant: ProductVariant;
  transaction: InventoryTransaction;
}

/** The open bill. A phone being used as the scanner passes true, which shows it as connected. */
export async function loadBill(isScanner: boolean): Promise<OpenBill> {
  const { data, error } = await supabase.rpc('get_bill', { p_is_scanner: isScanner });
  if (error) throw error;
  return {
    isStarted: data.is_started,
    customerName: data.customer_name ?? '',
    customerPhone: data.customer_phone ?? '',
    phoneConnected: data.phone_connected,
    nextBillNumber: data.next_bill_number ?? '',
    discount: data.discount ?? 0,
    discountIsPercent: data.discount_is_percent ?? true,
    items: data.items.map(
      (item: {
        variant_id: string;
        quantity: number;
        discount?: number;
        discount_is_percent?: boolean;
      }) => ({
        variantId: item.variant_id,
        quantity: item.quantity,
        discount: item.discount ?? 0,
        discountIsPercent: item.discount_is_percent ?? false,
      })
    ),
  };
}

/** Saves the open bill's customer. Leave both empty for a walk-in customer. */
export async function setBillCustomer(name: string, phone: string) {
  const { error } = await supabase.rpc('start_bill', { p_name: name, p_phone: phone });
  if (error) throw error;
}

/** The latest saved bills, or the latest that match a bill number, name or phone number. */
export async function loadSavedBills(businessId: string, search: string): Promise<Sale[]> {
  let query = supabase.from('sales').select('*, refunds(*)').eq('business_id', businessId);
  // These characters have a meaning of their own in a filter.
  const text = search.replace(/[%_*,()."\\]/g, ' ').trim();
  if (text) {
    const like = `ilike."%${text}%"`;
    query = query.or(`bill_number.${like},customer_name.${like},customer_phone.${like}`);
  }
  const { data, error } = await query
    .order('created_at', { ascending: false })
    .limit(SAVED_BILLS_LIMIT);
  if (error) throw error;
  return data;
}

export async function loadSavedBillTotals(): Promise<SavedBillTotals> {
  const { data, error } = await supabase.rpc('get_bill_totals');
  if (error) throw error;
  return data;
}

export async function loadShopReceiptDetails(): Promise<ShopReceiptDetails> {
  const { data, error } = await supabase.rpc('get_shop_receipt_details');
  if (error) throw error;
  return data;
}

/** For the bill of an online order, for its customer and the shop. */
export async function loadOrderBillDetails(
  orderId: string
): Promise<ShopReceiptDetails & { name: string }> {
  const { data, error } = await supabase.rpc('get_order_bill_details', { p_order_id: orderId });
  if (error) throw error;
  if (!data) throw new Error('The shop’s details could not be loaded.');
  return data;
}

export async function changeBillItem(variantId: string, delta: number) {
  const { error } = await supabase.rpc('change_bill_item', {
    p_variant_id: variantId,
    p_delta: delta,
  });
  if (error) throw error;
}

/** One discount on the whole bill, in rupees or percent. */
export async function setBillDiscount(discount: number, isPercent: boolean) {
  const { error } = await supabase.rpc('set_bill_discount', {
    p_discount: discount,
    p_is_percent: isPercent,
  });
  if (error) throw error;
}

export async function clearBill() {
  const { error } = await supabase.rpc('clear_bill');
  if (error) throw error;
}

export interface FinishedBill {
  /** What the cashier saw; nothing is sold if the real bill is different. */
  items: BillItem[];
  total: number;
  payment: BillPayment;
  /** The part that is paid later; 0 when everything is paid now. */
  credit: number;
  /** null when it was not typed in. */
  cashReceived: number | null;
}

/** Sells the bill, saves it and empties it, or does nothing if an item is short. */
export async function finishBill({ items, total, payment, credit, cashReceived }: FinishedBill) {
  const { data, error } = await supabase.rpc('finish_bill', {
    p_items: items.map((item) => ({ variant_id: item.variantId, quantity: item.quantity })),
    p_total: total,
    p_payment_method: payment,
    p_cash_received: cashReceived,
    p_credit: credit,
  });
  if (error) throw error;
  return data as { changes: StockChange[]; sale: Sale };
}

export interface NewRefund {
  /** The same for every try, so a refund is given only once. */
  requestId: string;
  saleId: string;
  items: { variantId: string; quantity: number }[];
  /** What the cashier saw; nothing is refunded if it is different. */
  amount: number;
  /** The part of it that comes off what the customer owes. */
  credit: number;
  payment: PaymentMode;
  isRestocked: boolean;
  reason: string;
}

export async function refundSale(refund: NewRefund) {
  const { data, error } = await supabase.rpc('refund_sale', {
    p_request_id: refund.requestId,
    p_sale_id: refund.saleId,
    p_items: refund.items.map(({ variantId, quantity }) => ({ variant_id: variantId, quantity })),
    p_amount: refund.amount,
    p_payment_method: refund.payment,
    p_is_restocked: refund.isRestocked,
    p_reason: refund.reason,
    p_credit: refund.credit,
  });
  if (error) throw error;
  return data as { changes: StockChange[]; refund: Refund };
}

export async function createProduct(product: Product, variants: ProductVariant[]) {
  const { data, error } = await supabase.rpc('create_product_with_gst', {
    p_product: product,
    p_variants: variants,
  });
  if (error) throw error;
  return data as string;
}

/** Uploads a product photo and returns its path for setProductImage. */
export async function uploadProductImage(businessId: string, image: Blob): Promise<string> {
  const name = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.jpg`;
  const path = `${businessId}/${name}`;
  const { error } = await supabase.storage
    .from(IMAGE_BUCKET)
    .upload(path, image, { contentType: 'image/jpeg' });
  if (error) throw error;
  return path;
}

export async function setProductImage(productId: string, imagePath: string) {
  const { data, error } = await supabase
    .from('products')
    .update({ image_path: imagePath })
    .eq('id', productId)
    .select('id');
  if (error) throw error;
  // Access rules make a blocked update succeed with no rows.
  if (data.length === 0) throw new Error('The photo could not be linked to the product.');
}

/** Gives a product another photo, or its first one. Returns the link to it. */
export async function changeProductImage(businessId: string, productId: string, image: Blob) {
  const { data: before, error } = await supabase
    .from('products')
    .select('image_path')
    .eq('id', productId)
    .maybeSingle();
  if (error) throw error;
  const path = await uploadProductImage(businessId, image);
  try {
    await setProductImage(productId, path);
  } catch (failure) {
    await removeUnusedImage(businessId, path);
    throw failure;
  }
  await removeUnusedImage(businessId, before?.image_path);
  return imageUrl(path);
}

/** Deletes a photo that this shop uploaded, unless a product of any shop still shows it. */
async function removeUnusedImage(businessId: string, path?: string | null) {
  if (!path?.startsWith(`${businessId}/`)) return;
  // A photo left behind does no harm, so nothing here is reported.
  try {
    const { data, error } = await supabase
      .from('products')
      .select('id')
      .eq('image_path', path)
      .limit(1);
    if (error || data.length > 0) return;
    await supabase.storage.from(IMAGE_BUCKET).remove([path]);
  } catch {}
}

/**
 * Gives products without a photo the photo of the same item in the shop it was bought from, or in
 * another approved shop. Returns how many got one.
 */
export async function fillMissingImages(): Promise<number> {
  const { data, error } = await supabase.rpc('fill_missing_product_images');
  if (error) throw error;
  return data;
}

/** Deletes products with all their packs, or none of them if one is on the open bill. */
export async function deleteProducts(productIds: string[]) {
  const { data, error } = await supabase.rpc('delete_products', { p_product_ids: productIds });
  if (error) throw error;
  const images = data as string[];
  if (images.length === 0) return;
  // The products are gone already; a photo left behind does no harm.
  await supabase.storage
    .from(IMAGE_BUCKET)
    .remove(images)
    .catch(() => {});
}

/** The shop's own categories and the ones shared by all shops. */
export async function loadCategories(businessId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('categories')
    .select('name')
    .eq('is_active', true)
    .or(`business_id.is.null,business_id.eq.${businessId}`);
  if (error) throw error;
  return data.map((row) => row.name);
}

/** Saves a category and returns its name, or the existing one when it is already there. */
export async function createCategory(name: string): Promise<string> {
  const { data, error } = await supabase.rpc('create_category', { p_name: name });
  if (error) throw error;
  return data;
}

let channelCount = 0;

/**
 * Calls onChange whenever any device changes this shop's rows in the table, and each time the
 * live connection starts, as changes may have been missed before it. Returns an unsubscribe.
 */
export function subscribeToChanges(
  table: 'product_variants' | 'bill_items' | 'open_bills',
  businessId: string,
  onChange: () => void
) {
  const channel = supabase
    // A new name each time: the previous channel may still be closing.
    .channel(`${table}-${businessId}-${++channelCount}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table, filter: `business_id=eq.${businessId}` },
      onChange
    )
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') onChange();
    });
  return () => {
    void supabase.removeChannel(channel);
  };
}

/** Machine-readable reason raised by the database functions, e.g. INSUFFICIENT_STOCK. */
export function errorCode(error: unknown): string | undefined {
  return (error as { details?: string } | null)?.details ?? undefined;
}

export function errorMessage(error: unknown): string {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  if (code === '23505' && message?.includes('barcode')) return 'That barcode is already used by another item in your shop.';
  if (code === 'PGRST202' || code === 'PGRST205') {
    return 'This is not set up in Supabase yet. Run the newest SQL file first.';
  }
  if (message?.includes('Failed to fetch')) {
    return 'Could not reach the server. Check your internet connection.';
  }
  return message || 'Something went wrong. Please try again.';
}
