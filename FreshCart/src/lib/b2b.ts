import { supabase } from '@/lib/supabase';

export const KERALA_DISTRICTS = [
  'Thiruvananthapuram', 'Kollam', 'Pathanamthitta', 'Alappuzha', 'Kottayam', 'Idukki', 'Ernakulam',
  'Thrissur', 'Palakkad', 'Malappuram', 'Kozhikode', 'Wayanad', 'Kannur', 'Kasaragod',
];

export type SupplierType = 'manufacturer' | 'distributor';
export type B2BOrderStatus = 'pending' | 'confirmed' | 'dispatched' | 'delivered' | 'rejected';

export type B2BSupplier = {
  id: string;
  user_id: string;
  company_name: string;
  supplier_type: SupplierType;
  gst_number: string | null;
  license_number: string | null;
  district: string | null;
  taluk: string | null;
  phone: string | null;
  approval_status: string;
  is_active: boolean;
};

export type B2BProduct = {
  id: string;
  supplier_id: string;
  brand: string | null;
  name: string;
  category_name: string | null;
  wholesale_price: number;
  mrp: number;
  pack_size: string | null;
  units_per_pack: number;
  min_order_qty: number;
  available_stock: number;
  image_url: string | null;
  is_active: boolean;
};

export type B2BOrderItem = {
  id: string;
  b2b_order_id: string;
  b2b_product_id: string | null;
  product_name: string;
  pack_size: string | null;
  units_per_pack: number;
  unit_wholesale_price: number;
  mrp: number;
  pack_quantity: number;
  line_total: number;
};

export type B2BOrder = {
  id: string;
  po_number: string;
  retailer_business_id: string;
  supplier_id: string;
  status: B2BOrderStatus;
  payment_terms: string | null;
  total_amount: number;
  delivery_address: string | null;
  notes: string | null;
  synced_to_inventory: boolean;
  created_at: string;
  b2b_order_items: B2BOrderItem[];
};

export const SUPPLIER_COLUMNS =
  'id, user_id, company_name, supplier_type, gst_number, license_number, district, taluk, phone, approval_status, is_active';
export const PRODUCT_COLUMNS =
  'id, supplier_id, brand, name, category_name, wholesale_price, mrp, pack_size, units_per_pack, min_order_qty, available_stock, image_url, is_active';
export const ORDER_COLUMNS =
  'id, po_number, retailer_business_id, supplier_id, status, payment_terms, total_amount, delivery_address, notes, synced_to_inventory, created_at, b2b_order_items(id, b2b_order_id, b2b_product_id, product_name, pack_size, units_per_pack, unit_wholesale_price, mrp, pack_quantity, line_total)';

export const STATUS_LABEL: Record<B2BOrderStatus, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  dispatched: 'Dispatched',
  delivered: 'Delivered',
  rejected: 'Rejected',
};

export const typeLabel = (type: string) => (type === 'manufacturer' ? 'Manufacturer' : 'Distributor');
export const rupees = (value: number) => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

// Margin for a retailer buying one pack: MRP value of the pack minus the wholesale pack price.
export function packMargin(product: Pick<B2BProduct, 'mrp' | 'units_per_pack' | 'wholesale_price'>) {
  const mrpValue = Number(product.mrp) * Number(product.units_per_pack);
  const margin = mrpValue - Number(product.wholesale_price);
  return { margin, percent: mrpValue > 0 ? (margin / mrpValue) * 100 : 0 };
}

export async function fetchOwnSupplier(): Promise<{ signedIn: boolean; supplier: B2BSupplier | null }> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { signedIn: false, supplier: null };
  const { data, error } = await supabase
    .from('b2b_suppliers')
    .select(SUPPLIER_COLUMNS)
    .eq('user_id', userData.user.id)
    .maybeSingle();
  if (error) throw error;
  return { signedIn: true, supplier: (data as B2BSupplier | null) ?? null };
}

// Manufacturer / Distributor accounts use the B2B partner layout instead of the retailer Business Studio.
export async function isSupplierAccount(authUserId: string, businessType?: string | null) {
  if (['manufacturer', 'distributor'].includes((businessType ?? '').toLowerCase())) return true;
  const { data, error } = await supabase.from('b2b_suppliers').select('id').eq('user_id', authUserId).maybeSingle();
  if (error) throw error;
  return !!data;
}

export function generatePoNumber() {
  const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  return `PO-${stamp}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
}

function slugify(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'general';
}

async function ensureCategory(businessId: string, name: string) {
  const categoryName = name.trim() || 'Wholesale Stock';
  const { data: existing, error } = await supabase
    .from('categories')
    .select('id')
    .eq('business_id', businessId)
    .ilike('name', categoryName)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (existing) return existing.id as string;
  const { data: created, error: createError } = await supabase
    .from('categories')
    .insert({ business_id: businessId, name: categoryName, slug: slugify(categoryName), is_active: true })
    .select('id')
    .single();
  if (createError) throw createError;
  return created.id as string;
}

// Adds each delivered line (packs x units per pack) to the shop's matching product, or creates the product.
export async function syncOrderToInventory(order: B2BOrder, supplierProducts: Map<string, B2BProduct>) {
  const { data: fresh, error: freshError } = await supabase
    .from('b2b_orders')
    .select('status, synced_to_inventory')
    .eq('id', order.id)
    .single();
  if (freshError) throw freshError;
  if (fresh.status !== 'delivered' || fresh.synced_to_inventory) {
    throw new Error('This order is not eligible for inventory sync (already synced or not delivered).');
  }

  // Claim the order first so a double tap cannot add the stock twice.
  const { data: claimed, error: claimError } = await supabase
    .from('b2b_orders')
    .update({ synced_to_inventory: true })
    .eq('id', order.id)
    .eq('synced_to_inventory', false)
    .select('id');
  if (claimError) throw claimError;
  if (!claimed?.length) throw new Error('This order has already been synced.');

  try {
    for (const item of order.b2b_order_items) {
      const units = Number(item.pack_quantity) * Number(item.units_per_pack);
      const source = item.b2b_product_id ? supplierProducts.get(item.b2b_product_id) : undefined;
      const { data: match, error: matchError } = await supabase
        .from('products')
        .select('id, stock_quantity')
        .eq('business_id', order.retailer_business_id)
        .ilike('name', item.product_name)
        .limit(1)
        .maybeSingle();
      if (matchError) throw matchError;

      if (match) {
        const { error } = await supabase
          .from('products')
          .update({ stock_quantity: Number(match.stock_quantity ?? 0) + units })
          .eq('id', match.id);
        if (error) throw error;
      } else {
        const categoryId = await ensureCategory(order.retailer_business_id, source?.category_name ?? '');
        const { error } = await supabase.from('products').insert({
          business_id: order.retailer_business_id,
          category_id: categoryId,
          name: item.product_name,
          brand: source?.brand ?? null,
          price: Number(item.mrp),
          compare_at_price: null,
          unit: 'piece',
          stock_quantity: units,
          is_active: true,
        });
        if (error) throw error;
      }
    }
  } catch (error) {
    await supabase.from('b2b_orders').update({ synced_to_inventory: false }).eq('id', order.id);
    throw error;
  }
}
