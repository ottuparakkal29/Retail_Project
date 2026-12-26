export type NavTab = 'home' | 'categories' | 'shops';

export type ProfileMenuKey =
  | 'notification'
  | 'deliveryman'
  | 'dashboard'
  | 'profile'
  | 'logout';

export type PaymentMode = 'upi' | 'cod';

export interface Shop {
  id: string;
  name: string;
  district: string;
}

export interface WeightVariant {
  id: string;
  label: string;
  price: number;
  stock: number;
  /** Price per kg or litre, when the pack is sold by weight or volume. */
  unitPrice?: { price: number; per: 'kg' | 'L' };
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
  quantity: number;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  timeAgo: string;
  read: boolean;
  type: 'order' | 'stock' | 'offer';
}

export interface DeliveryJob {
  id: string;
  shopName: string;
  dropArea: string;
  itemsCount: number;
  payout: number;
  distanceKm: number;
  status: 'Ready for Pickup' | 'En Route';
}

export interface OrderRecord {
  orderId: string;
  placedAt: string;
  otp: string;
  paymentMode: PaymentMode;
  address: string;
  eta: string;
  itemCount: number;
  grandTotal: number;
  deliveryFee: number;
  handlingFee: number;
  items: {
    name: string;
    variantLabel: string;
    shopName: string;
    quantity: number;
    lineTotal: number;
  }[];
}
