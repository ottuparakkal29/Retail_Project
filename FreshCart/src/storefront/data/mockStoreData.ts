import { DeliveryJob } from '../types/store';
import { IMAGES } from '../images';

export const FREE_DELIVERY_THRESHOLD = 299;
export const STANDARD_DELIVERY_FEE = 25;
export const HANDLING_FEE = 5;

export const HERO_IMAGE_URL = IMAGES.heroBanner;

/** Off until orders are saved and sent to the shop; the checkout below is only a preview. */
export const ORDERS_OPEN = false;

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

export function formatRupees(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}
