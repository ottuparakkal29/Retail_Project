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
  bitterGourd: toUri(require('../../assets/images/storefront/prod_bitter_gourd_1798267090094.jpg')),
  mattaRice: toUri(require('../../assets/images/storefront/prod_matta_rice_1798267090460.jpg')),
  coconutOil: toUri(require('../../assets/images/storefront/prod_coconut_oil_1798267091839.jpg')),
  spicesPepper: toUri(require('../../assets/images/storefront/prod_spices_pepper_1798267093195.jpg')),
  organicBananas: toUri(require('../../assets/images/storefront/prod_organic_bananas_1798267092690.jpg')),
};
