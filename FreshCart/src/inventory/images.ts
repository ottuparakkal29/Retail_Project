// Bundled images. Metro resolves an image require to `{ uri, width, height }`
// (or a plain string) on web and inside DOM components; normalise to a URL.
type AssetModule = string | { uri?: string; default?: unknown } | undefined;

function toUri(mod: AssetModule): string {
  if (!mod) return '';
  if (typeof mod === 'string') return mod;
  if (typeof mod.uri === 'string') return mod.uri;
  return toUri(mod.default as AssetModule);
}

export const IMAGES = {
  basmatiRice: toUri(require('../../assets/images/inventory/product_basmati_rice_1798263515854.jpg')),
  bitterGourd: toUri(require('../../assets/images/inventory/product_bitter_gourd_1798263518013.jpg')),
  coconutOil: toUri(require('../../assets/images/inventory/product_coconut_oil_1798263520478.jpg')),
  blackPepper: toUri(require('../../assets/images/inventory/product_black_pepper_1798263520210.jpg')),
};
