/** Added to the dashboard address by the QR code that connects a phone for scanning. */
export const BILLING_LINK_QUERY = '?page=billing';

/** True when the dashboard was opened from that QR code. */
export const openedForBilling = () => window.location.search === BILLING_LINK_QUERY;

/** Phones and tablets, where the camera is easy to point at a barcode. */
export const isHandheld = () => window.matchMedia('(pointer: coarse)').matches;
