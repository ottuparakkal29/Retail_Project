export type NavTab = 'home' | 'categories' | 'shops';

export type ProfileMenuKey =
  | 'orders'
  | 'notification'
  | 'deliveryman'
  | 'dashboard'
  | 'profile'
  | 'logout';

/** The menu items that open a panel. */
export type ProfilePanel = 'notification' | 'profile';

export interface Shop {
  id: string;
  name: string;
  district: string;
}

export interface WeightVariant {
  id: string;
  label: string;
  /** Of one lot, like the stock: a pack, or a full carton from a manufacturer. */
  price: number;
  stock: number;
  /** How many packs, or kg of loose goods, are in one lot. */
  lotSize: number;
  /** Price per kg or litre, when the pack is sold by weight or volume. */
  unitPrice?: { price: number; per: 'kg' | 'L' | 'pack' };
}

export interface Product {
  id: string;
  name: string;
  category: string;
  shopId: string;
  imageUrl?: string;
  /** Never empty. */
  variants: WeightVariant[];
  defaultVariantIndex: number;
  /** Optional free-text description entered by the shop owner. */
  description?: string;
}

export interface Catalog {
  products: Product[];
  shops: Shop[];
}

export interface CartItem {
  productId: string;
  variantId: string;
  /** In lots. */
  quantity: number;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  timeAgo: string;
  read: boolean;
}
