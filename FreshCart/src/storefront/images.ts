// Bundled images. On web and inside DOM components Metro resolves an image
// require to `{ uri, width, height }` (or a plain string), so normalise to a URL.
type AssetModule = string | { uri?: string; default?: unknown } | undefined;

function toUri(mod: AssetModule): string {
  if (!mod) return '';
  if (typeof mod === 'string') return mod;
  if (typeof mod.uri === 'string') return mod.uri;
  return toUri(mod.default as AssetModule);
}

export const IMAGES = {
  heroBanner: toUri(require('../../assets/images/storefront/hero-banner.png')),
  heroBasket: toUri(require('../../assets/images/storefront/hero_freshcart_basket_1798267091970.jpg')),
  deliveryRider: toUri(require('../../assets/images/delivery/delivery-rider.webp')),
};
