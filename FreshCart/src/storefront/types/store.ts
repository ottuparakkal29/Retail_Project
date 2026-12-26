export type CategoryId =
  | 'all'
  | 'vegetables'
  | 'rice-grains'
  | 'oils-spices'
  | 'dairy-bakery'
  | 'organic-picks';

export type NavTab = 'home' | 'categories' | 'shops';

export type ProfileMenuKey =
  | 'notification'
  | 'deliveryman'
  | 'dashboard'
  | 'profile'
  | 'logout';

export type PaymentMode = 'upi' | 'cod';

export type IllustrationKey = 'a2-milk' | 'okra' | 'appam-batter';

export interface Category {
  id: CategoryId;
  label: string;
}

export interface Shop {
  id: string;
  name: string;
  shortName: string;
  neighborhood: string;
  specialty: string;
  rating: number;
  reviewCount: number;
  deliveryEta: string;
  verified: boolean;
  openUntil: string;
  distanceKm: number;
}

export interface WeightVariant {
  id: string;
  label: string;
  packDescription: string;
  price: number;
  mrp: number;
  baseUnitQty: number;
  baseUnitLabel: 'kg' | 'L';
}

export interface ProductDetails {
  description: string;
  origin: string;
  storage: string;
  shelfLife: string;
  nutritionHighlights: string[];
}

export interface Product {
  id: string;
  name: string;
  localSubtitle: string;
  shopId: string;
  primaryCategory: Exclude<CategoryId, 'all'>;
  categories: Exclude<CategoryId, 'all'>[];
  imageUrl?: string;
  illustrationKey?: IllustrationKey;
  rating: number;
  reviewCount: number;
  stockLeft: number;
  freshnessNote: string;
  variants: WeightVariant[];
  defaultVariantIndex: number;
  details: ProductDetails;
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
  mrpTotal: number;
  discount: number;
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
