import { supabase } from '@/lib/supabase';

const PRODUCT_BUCKET = 'product-images';
const CATEGORY_BUCKET = 'category-images';

export function getProductImageUrl(path: string | null | undefined) {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return supabase.storage.from(PRODUCT_BUCKET).getPublicUrl(path).data.publicUrl;
}

export function getCategoryImageUrl(path: string | null | undefined) {
  return path ? supabase.storage.from(CATEGORY_BUCKET).getPublicUrl(path).data.publicUrl : null;
}
