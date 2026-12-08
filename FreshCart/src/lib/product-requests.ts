export type ProductRequest = {
  id: string;
  customer_id: string;
  product_name: string;
  category_hint: string | null;
  notes: string | null;
  district: string | null;
  taluk: string | null;I
  village: string | null;
  status: string;
  fulfilled_by_business_id: string | null;
  created_at: string;
};

export const PRODUCT_REQUEST_COLUMNS =
  'id, customer_id, product_name, category_hint, notes, district, taluk, village, status, fulfilled_by_business_id, created_at';

// Removes characters that would break a PostgREST `or()` filter or act as ilike wildcards.
export function toSearchPattern(term: string) {
  const clean = term.replace(/[%_*,()\\]/g, ' ').replace(/\s+/g, ' ').trim();
  return clean ? `%${clean}%` : '';
}

export function formatLocation(parts: (string | null | undefined)[]) {
  return parts.filter(Boolean).join(', ');
}
