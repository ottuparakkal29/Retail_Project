export const UPDATE_TYPES = [
  { value: 'daily_update', label: 'Daily update' },
  { value: 'offer', label: 'Offer' },
  { value: 'new_arrival', label: 'New arrival' },
  { value: 'festival_special', label: 'Festival special' },
] as const;

export type UpdateType = (typeof UPDATE_TYPES)[number]['value'];
export type ShopUpdate = {
  id: string;
  business_id: string;
  title: string;
  description: string | null;
  update_type: UpdateType;
  festival_tag: string | null;
  image_url: string | null;
  valid_until: string | null;
  is_active: boolean;
  created_at: string;
};

export type UpdateShop = {
  id: string;
  business_name: string;
  district: string | null;
  taluk: string | null;
  village: string | null;
};

export type FeedItem = { update: ShopUpdate; shop: UpdateShop };

export function joinShopUpdates(updates: ShopUpdate[], shops: UpdateShop[]): FeedItem[] {
  const byId = new Map(shops.map((shop) => [shop.id, shop]));
  return updates.flatMap((update) => {
    const shop = byId.get(update.business_id);
    return shop ? [{ update, shop }] : [];
  });
}

export function filterShopUpdates(
  items: FeedItem[],
  filters: { district: string; taluk: string; village: string; followed: Set<string> | null; now: number; types?: UpdateType[] | null },
) {
  return items.filter(({ update, shop }) =>
    update.is_active &&
    (!filters.types || filters.types.includes(update.update_type)) &&
    (!filters.district || shop.district?.trim() === filters.district) &&
    (!filters.taluk || shop.taluk?.trim() === filters.taluk) &&
    (!filters.village || shop.village?.trim() === filters.village) &&
    (!update.valid_until || new Date(update.valid_until).getTime() >= filters.now) &&
    (!filters.followed || filters.followed.has(shop.id)),
  );
}

export const TYPE_FILTERS: { label: string; types: UpdateType[] | null }[] = [
  { label: 'All', types: null },
  { label: 'Offers', types: ['offer'] },
  { label: 'New Arrivals', types: ['new_arrival'] },
  { label: 'Festival Specials', types: ['festival_special'] },
];

export const UPDATE_STYLES: Record<UpdateType, { badge: string; colors: [string, string]; icon: string; text: string }> = {
  daily_update: { badge: '#3b5b8c', colors: ['#7aa7e0', '#3b5b8c'], icon: '📰', text: 'DAILY UPDATE' },
  offer: { badge: '#d62f2f', colors: ['#ff8a5c', '#d62f2f'], icon: '🏷️', text: 'OFFER' },
  new_arrival: { badge: '#138a39', colors: ['#7fd68f', '#138a39'], icon: '🛒', text: 'NEW ARRIVAL' },
  festival_special: { badge: '#e08a00', colors: ['#ffd36b', '#e08a00'], icon: '🎉', text: 'FESTIVAL SPECIAL' },
};

export function relativeTime(createdAt: string, now: number) {
  const diff = Math.max(0, now - new Date(createdAt).getTime());
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours < 6 ? `${hours}h ago` : 'Today';
  const days = Math.floor(hours / 24);
  return days === 1 ? 'Yesterday' : `${days}d ago`;
}

export function updateTypeLabel(type: UpdateType) {
  return UPDATE_TYPES.find((item) => item.value === type)?.label ?? type;
}
