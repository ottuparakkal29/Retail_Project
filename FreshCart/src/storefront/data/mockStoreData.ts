import {
  CartItem,
  Category,
  DeliveryJob,
  NotificationItem,
  Product,
  Shop,
} from '../types/store';
import { IMAGES } from '../images';

export const FREE_DELIVERY_THRESHOLD = 299;
export const STANDARD_DELIVERY_FEE = 25;
export const HANDLING_FEE = 5;

export const HERO_IMAGE_URL = IMAGES.heroBanner;

export const CATEGORIES: Category[] = [
  { id: 'all', label: 'All Items' },
  { id: 'vegetables', label: 'Fresh Vegetables' },
  { id: 'rice-grains', label: 'Rice & Grains' },
  { id: 'oils-spices', label: 'Oils & Spices' },
  { id: 'dairy-bakery', label: 'Dairy & Bakery' },
  { id: 'organic-picks', label: 'Organic Farm Picks' },
];

export const SHOPS: Shop[] = [
  {
    id: 'shop-b5',
    name: 'B5 Products',
    shortName: 'B5 Products',
    neighborhood: 'Ayyanthole, Thrissur',
    specialty: 'Morning-harvest produce, single-origin grains, wood-pressed oils & farm dairy',
    rating: 4.9,
    reviewCount: 1349,
    deliveryEta: '20–25 mins',
    verified: true,
    openUntil: '9:30 PM',
    distanceKm: 1.8,
  },
];

export const PRODUCTS: Product[] = [
  {
    id: 'prod-bitter-gourd',
    name: 'Fresh Bitter Gourd',
    localSubtitle: 'Kaipakka · Organic Farm Pick',
    shopId: 'shop-b5',
    primaryCategory: 'vegetables',
    categories: ['vegetables', 'organic-picks'],
    imageUrl: IMAGES.bitterGourd,
    rating: 4.8,
    reviewCount: 146,
    stockLeft: 18,
    defaultVariantIndex: 1,
    variants: [
      {
        id: 'bg-250g',
        label: '250g',
        packDescription: '250g Pack',
        price: 28,
        mrp: 34,
        baseUnitQty: 0.25,
        baseUnitLabel: 'kg',
      },
      {
        id: 'bg-500g',
        label: '500g',
        packDescription: '500g Pack',
        price: 52,
        mrp: 62,
        baseUnitQty: 0.5,
        baseUnitLabel: 'kg',
      },
      {
        id: 'bg-1kg',
        label: '1kg',
        packDescription: '1kg Pack',
        price: 98,
        mrp: 118,
        baseUnitQty: 1,
        baseUnitLabel: 'kg',
      },
    ],
    description:
      'Crisp, deep-green ridged bitter gourds cultivated without synthetic pesticides by smallholder farms near Wadakkanchery. Hand-graded each morning for firm texture and bright flesh.',
  },
  {
    id: 'prod-matta-rice',
    name: 'Palakkadan Matta Rice',
    localSubtitle: 'Rosematta · Single-Origin Parboiled',
    shopId: 'shop-b5',
    primaryCategory: 'rice-grains',
    categories: ['rice-grains'],
    imageUrl: IMAGES.mattaRice,
    rating: 4.9,
    reviewCount: 284,
    stockLeft: 24,
    defaultVariantIndex: 0,
    variants: [
      {
        id: 'mr-1kg',
        label: '1kg',
        packDescription: '1kg Jute-Style Pouch',
        price: 78,
        mrp: 90,
        baseUnitQty: 1,
        baseUnitLabel: 'kg',
      },
      {
        id: 'mr-2kg',
        label: '2kg',
        packDescription: '2kg Family Pack',
        price: 152,
        mrp: 176,
        baseUnitQty: 2,
        baseUnitLabel: 'kg',
      },
      {
        id: 'mr-5kg',
        label: '5kg',
        packDescription: '5kg Pantry Sack',
        price: 365,
        mrp: 425,
        baseUnitQty: 5,
        baseUnitLabel: 'kg',
      },
    ],
    description:
      'Plump, earthy red-bran Matta grains sourced directly from Palakkad black-soil paddies. Traditional slow parboiling locks in natural aroma and holds up cleanly with sambar, fish curry, and thoran.',
  },
  {
    id: 'prod-coconut-oil',
    name: 'Cold-Pressed Coconut Oil',
    localSubtitle: 'Marachekku · Unrefined Virgin',
    shopId: 'shop-b5',
    primaryCategory: 'oils-spices',
    categories: ['oils-spices', 'organic-picks'],
    imageUrl: IMAGES.coconutOil,
    rating: 4.9,
    reviewCount: 219,
    stockLeft: 14,
    defaultVariantIndex: 1,
    variants: [
      {
        id: 'co-250ml',
        label: '250ml',
        packDescription: '250ml Glass Bottle',
        price: 98,
        mrp: 115,
        baseUnitQty: 0.25,
        baseUnitLabel: 'L',
      },
      {
        id: 'co-500ml',
        label: '500ml',
        packDescription: '500ml Glass Bottle',
        price: 185,
        mrp: 220,
        baseUnitQty: 0.5,
        baseUnitLabel: 'L',
      },
      {
        id: 'co-1l',
        label: '1L',
        packDescription: '1L Kitchen Bottle',
        price: 355,
        mrp: 420,
        baseUnitQty: 1,
        baseUnitLabel: 'L',
      },
    ],
    description:
      'Extracted slowly in traditional Vagai wood chekku mills using sun-dried sulphur-free copra from coastal Thrissur groves. Fragrant, golden-clear, and ideal for everyday tempering and cooking.',
  },
  {
    id: 'prod-malabar-spices',
    name: 'Malabar Pepper & Cardamom',
    localSubtitle: 'Idukki Grade · Whole Spice Trio',
    shopId: 'shop-b5',
    primaryCategory: 'oils-spices',
    categories: ['oils-spices'],
    imageUrl: IMAGES.spicesPepper,
    rating: 4.9,
    reviewCount: 173,
    stockLeft: 9,
    defaultVariantIndex: 1,
    variants: [
      {
        id: 'sp-250g',
        label: '250g',
        packDescription: '250g Airtight Jar',
        price: 245,
        mrp: 290,
        baseUnitQty: 0.25,
        baseUnitLabel: 'kg',
      },
      {
        id: 'sp-500g',
        label: '500g',
        packDescription: '500g Refill Pack',
        price: 465,
        mrp: 555,
        baseUnitQty: 0.5,
        baseUnitLabel: 'kg',
      },
      {
        id: 'sp-1kg',
        label: '1kg',
        packDescription: '1kg Pantry Pack',
        price: 890,
        mrp: 1080,
        baseUnitQty: 1,
        baseUnitLabel: 'kg',
      },
    ],
    description:
      'High-elevation Tellicherry garbled black peppercorns paired with bold 8mm green cardamom pods and sun-cured turmeric rounds. Shade-dried to lock in essential oils and citrusy warmth.',
  },
  {
    id: 'prod-nendran-bananas',
    name: 'Nendran Farm Bananas',
    localSubtitle: 'Ethan Pazham · Naturally Ripened',
    shopId: 'shop-b5',
    primaryCategory: 'organic-picks',
    categories: ['organic-picks', 'vegetables'],
    imageUrl: IMAGES.organicBananas,
    rating: 4.8,
    reviewCount: 204,
    stockLeft: 31,
    defaultVariantIndex: 1,
    variants: [
      {
        id: 'nb-500g',
        label: '500g',
        packDescription: 'Approx. 3–4 Bananas',
        price: 42,
        mrp: 50,
        baseUnitQty: 0.5,
        baseUnitLabel: 'kg',
      },
      {
        id: 'nb-1kg',
        label: '1kg',
        packDescription: 'Approx. 6–7 Bananas',
        price: 78,
        mrp: 94,
        baseUnitQty: 1,
        baseUnitLabel: 'kg',
      },
      {
        id: 'nb-2kg',
        label: '2kg',
        packDescription: 'Family Bunch (2kg)',
        price: 148,
        mrp: 180,
        baseUnitQty: 2,
        baseUnitLabel: 'kg',
      },
    ],
    description:
      'Authentic Thrissur-grown Nendran bananas with velvety golden flesh and balanced sweetness. Wonderful steamed for breakfast, pan-roasted in ghee, or sliced fresh with morning oats.',
  },
  {
    id: 'prod-a2-milk',
    name: 'Fresh A2 Cow Milk',
    localSubtitle: 'Vechur & Gir Blend · Morning Batch',
    shopId: 'shop-b5',
    primaryCategory: 'dairy-bakery',
    categories: ['dairy-bakery', 'organic-picks'],
    illustrationKey: 'a2-milk',
    rating: 4.8,
    reviewCount: 162,
    stockLeft: 12,
    defaultVariantIndex: 1,
    variants: [
      {
        id: 'am-500ml',
        label: '500ml',
        packDescription: '500ml Glass Bottle',
        price: 48,
        mrp: 55,
        baseUnitQty: 0.5,
        baseUnitLabel: 'L',
      },
      {
        id: 'am-1l',
        label: '1L',
        packDescription: '1L Glass Bottle',
        price: 92,
        mrp: 108,
        baseUnitQty: 1,
        baseUnitLabel: 'L',
      },
      {
        id: 'am-2l',
        label: '2L',
        packDescription: '2 × 1L Morning Pack',
        price: 178,
        mrp: 210,
        baseUnitQty: 2,
        baseUnitLabel: 'L',
      },
    ],
    description:
      'Unprocessed, full-cream A2 milk from free-grazing indigenous cows at a single partner dairy. Gently chilled immediately after milking and sealed in sanitized glass bottles for clean natural taste.',
  },
  {
    id: 'prod-tender-okra',
    name: 'Tender Okra (Lady’s Finger)',
    localSubtitle: 'Vendakka · Morning Harvest',
    shopId: 'shop-b5',
    primaryCategory: 'vegetables',
    categories: ['vegetables'],
    illustrationKey: 'okra',
    rating: 4.7,
    reviewCount: 98,
    stockLeft: 22,
    defaultVariantIndex: 1,
    variants: [
      {
        id: 'ok-250g',
        label: '250g',
        packDescription: '250g Farm Pouch',
        price: 22,
        mrp: 28,
        baseUnitQty: 0.25,
        baseUnitLabel: 'kg',
      },
      {
        id: 'ok-500g',
        label: '500g',
        packDescription: '500g Farm Pouch',
        price: 40,
        mrp: 50,
        baseUnitQty: 0.5,
        baseUnitLabel: 'kg',
      },
      {
        id: 'ok-1kg',
        label: '1kg',
        packDescription: '1kg Value Pack',
        price: 76,
        mrp: 96,
        baseUnitQty: 1,
        baseUnitLabel: 'kg',
      },
    ],
    description:
      'Slender, bright-green okra pods harvested young so every tip snaps cleanly. Selected for low seediness, making them crisp for mezhukkupuratti, stir-fries, and fragrant coconut pachadi.',
  },
  {
    id: 'prod-appam-batter',
    name: 'Stone-Ground Appam Batter',
    localSubtitle: 'Pachari & Coconut · Preservative-Free',
    shopId: 'shop-b5',
    primaryCategory: 'dairy-bakery',
    categories: ['dairy-bakery'],
    illustrationKey: 'appam-batter',
    rating: 4.8,
    reviewCount: 185,
    stockLeft: 16,
    defaultVariantIndex: 0,
    variants: [
      {
        id: 'ab-500g',
        label: '500g',
        packDescription: '500g Tub (~6 Appams)',
        price: 45,
        mrp: 52,
        baseUnitQty: 0.5,
        baseUnitLabel: 'kg',
      },
      {
        id: 'ab-1kg',
        label: '1kg',
        packDescription: '1kg Tub (~12 Appams)',
        price: 84,
        mrp: 98,
        baseUnitQty: 1,
        baseUnitLabel: 'kg',
      },
      {
        id: 'ab-2kg',
        label: '2kg',
        packDescription: '2kg Weekend Pack',
        price: 160,
        mrp: 190,
        baseUnitQty: 2,
        baseUnitLabel: 'kg',
      },
    ],
    description:
      'Classic wet-stone ground batter crafted from soaked raw rice, freshly grated coconut, cooked rice pearls, and a whisper of yeast for lacy golden edges and pillowy soft centres.',
  },
];

// Pre-loaded cart items so the itemized breakdown is immediately visible:
// Bitter Gourd 500g (₹52, MRP ₹62) + Coconut Oil 500ml (₹185, MRP ₹220)
// MRP Total = ₹282 | Discount = -₹45 | Subtotal = ₹237 (₹62 away from FREE delivery at ₹299!)
export const INITIAL_CART_ITEMS: CartItem[] = [
  { productId: 'prod-bitter-gourd', variantId: 'bg-500g', quantity: 1 },
  { productId: 'prod-coconut-oil', variantId: 'co-500ml', quantity: 1 },
];

export const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'notif-1',
    title: 'Fresh morning batch arrived',
    message:
      'B5 Products just restocked organic Kaipakka and Nendran bananas picked at 5:30 AM.',
    timeAgo: '14 mins ago',
    read: false,
    type: 'stock',
  },
  {
    id: 'notif-2',
    title: 'Free delivery threshold nearby',
    message:
      'Add ₹62 more to your current FreshCart basket to waive the ₹25 delivery fee automatically.',
    timeAgo: '1 hr ago',
    read: false,
    type: 'offer',
  },
  {
    id: 'notif-3',
    title: 'Order #FC-2041 delivered',
    message:
      'Delivered from B5 Products with verified OTP 6194. Thank you for shopping with us!',
    timeAgo: 'Yesterday',
    read: true,
    type: 'order',
  },
];

export const DELIVERY_JOBS: DeliveryJob[] = [
  {
    id: 'JOB-882',
    shopName: 'B5 Products',
    dropArea: 'West Fort, Thrissur',
    itemsCount: 4,
    payout: 42,
    distanceKm: 2.1,
    status: 'Ready for Pickup',
  },
  {
    id: 'JOB-885',
    shopName: 'B5 Products',
    dropArea: 'Viyyur, Thrissur',
    itemsCount: 2,
    payout: 36,
    distanceKm: 1.9,
    status: 'En Route',
  },
];

export const USER_PROFILE = {
  name: 'Ananya Menon',
  initials: 'AM',
  phone: '+91 98470 42190',
  email: 'ananya.menon@example.com',
  address: 'House 14, Rose Gardens, Ayyanthole, Thrissur 680003',
  memberSince: 'March 2024',
  savedOrdersCount: 18,
};

export function getShopById(shopId: string): Shop {
  return SHOPS.find((s) => s.id === shopId) ?? SHOPS[0];
}

export function getProductById(productId: string): Product | undefined {
  return PRODUCTS.find((p) => p.id === productId);
}

export function getDiscountPercent(price: number, mrp: number): number {
  if (mrp <= price || mrp <= 0) return 0;
  return Math.round(((mrp - price) / mrp) * 100);
}

export function formatRupees(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}
