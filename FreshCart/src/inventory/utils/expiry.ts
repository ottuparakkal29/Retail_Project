import type { ExpiryLot } from '../expiryApi';

/** The shop is told this many days before. */
export const SOON_DAYS = 30;
const DAY_MS = 86400000;

const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;

/** 0 on the date itself, when an item may still be sold. Negative once it has expired. */
export const daysLeft = (expiresOn: string) =>
  dayNumber(expiresOn) - dayNumber(new Date().toLocaleDateString('en-CA'));

export const formatExpiry = (expiresOn: string) =>
  new Date(`${expiresOn}T00:00:00`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

/** For example "Expires in 12 days". */
export function expiryText(expiresOn: string): string {
  const days = daysLeft(expiresOn);
  if (days < 0) return days === -1 ? 'Expired yesterday' : `Expired ${-days} days ago`;
  if (days === 0) return 'Expires today';
  if (days === 1) return 'Expires tomorrow';
  // A narrow column breaks the line only before the number or the date.
  const when = days <= SOON_DAYS ? `in ${days} days` : formatExpiry(expiresOn);
  return `Expires ${when.replaceAll(' ', '\u00a0')}`;
}

export interface ItemExpiry {
  /** What expires first comes first. */
  lots: ExpiryLot[];
  /** How many have expired. */
  expired: number;
  /** How many expire soon. */
  soon: number;
}

/** The lots of every item that has a date, by the item's id. */
export function expiryByItem(lots: ExpiryLot[]): Map<string, ItemExpiry> {
  const items = new Map<string, ItemExpiry>();
  for (const lot of lots) {
    const item = items.get(lot.variant_id) ?? { lots: [], expired: 0, soon: 0 };
    const days = daysLeft(lot.expires_on);
    item.lots.push(lot);
    if (days < 0) item.expired += lot.quantity;
    else if (days <= SOON_DAYS) item.soon += lot.quantity;
    items.set(lot.variant_id, item);
  }
  return items;
}
