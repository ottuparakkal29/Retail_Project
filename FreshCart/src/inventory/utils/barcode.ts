import { BarcodeFormat, ProductVariant } from '../types/inventory';

// EAN-13 parity and encoding tables (ISO/IEC 15420)
const EAN_PARITY: string[] = [
  'LLLLLL',
  'LLGLGG',
  'LLGGLG',
  'LLGGGL',
  'LGLLGG',
  'LGGLLG',
  'LGGGLL',
  'LGLGLG',
  'LGLGGL',
  'LGGLGL',
];

const EAN_L_CODES: string[] = [
  '0001101',
  '0011001',
  '0010011',
  '0111101',
  '0100011',
  '0110001',
  '0101111',
  '0111011',
  '0110111',
  '0001011',
];

const EAN_G_CODES: string[] = [
  '0100111',
  '0110011',
  '0011011',
  '0100001',
  '0011101',
  '0111001',
  '0000101',
  '0010001',
  '0001001',
  '0010111',
];

const EAN_R_CODES: string[] = [
  '1110010',
  '1100110',
  '1101100',
  '1000010',
  '1011100',
  '1001110',
  '1010000',
  '1000100',
  '1001000',
  '1110100',
];

// Code 128 width patterns (ISO/IEC 15417), values 0..105 (6 modules, sum=11), 106=STOP (7 modules, sum=13)
const CODE128_PATTERNS: string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

const START_B = 104;
const STOP_CODE = 106;

/**
 * Calculates the exact Modulo-10 EAN-13 check digit using alternating
 * weights 1 and 3 from left to right across the first 12 digits.
 */
export function calculateEan13CheckDigit(first12: string): string {
  const digits = first12.replace(/\D/g, '');
  if (digits.length !== 12) {
    throw new Error('EAN-13 check digit calculation requires exactly 12 digits.');
  }
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const weight = i % 2 === 0 ? 1 : 3;
    sum += Number(digits[i]) * weight;
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return String(checkDigit);
}

/** The last digit of a 13 or 14-digit code. From the right, the digits count 3, 1, 3, 1... */
function gtinCheckDigit(digits: string): string {
  const sum = [...digits]
    .reverse()
    .reduce((total, digit, place) => total + Number(digit) * (place % 2 === 0 ? 3 : 1), 0);
  return String((10 - (sum % 10)) % 10);
}

/** True for a 13-digit (EAN-13) or 14-digit (ITF-14) code with the right check digit. */
export const isGtin = (code: string) =>
  /^\d{13,14}$/.test(code) && gtinCheckDigit(code.slice(0, -1)) === code.slice(-1);

/** The 14-digit code for a carton of the item with this EAN-13. */
export function cartonBarcodeFor(ean13: string): string {
  const digits = `1${ean13.slice(0, 12)}`;
  return digits + gtinCheckDigit(digits);
}

/** Made inside a shop, not given out by GS1. */
export const isOwnBarcode = (code: string) => /^(2\d{12}|\d2\d{12}|FC-.*)$/i.test(code.trim());

/**
 * Validates whether a string is a mathematically valid 13-digit EAN-13 barcode.
 */
export function validateEan13(code: string): boolean {
  const trimmed = code.trim();
  if (!/^\d{13}$/.test(trimmed)) return false;
  return calculateEan13CheckDigit(trimmed.slice(0, 12)) === trimmed[12];
}

/**
 * Validates Code128B input (printable ASCII 32..126, non-empty).
 */
export function validateCode128(code: string): boolean {
  const trimmed = code.trim();
  if (trimmed.length < 3 || trimmed.length > 36) return false;
  for (let i = 0; i < trimmed.length; i++) {
    const charCode = trimmed.charCodeAt(i);
    if (charCode < 32 || charCode > 126) return false;
  }
  return true;
}

export function validateBarcode(code: string, format: BarcodeFormat): { valid: boolean; message?: string } {
  const trimmed = code.trim();
  if (!trimmed) return { valid: false, message: 'Barcode is required.' };
  if (format === 'EAN13') {
    if (!/^\d+$/.test(trimmed)) return { valid: false, message: 'EAN-13 must contain digits only.' };
    if (trimmed.length !== 13) return { valid: false, message: 'EAN-13 must be exactly 13 digits.' };
    if (!validateEan13(trimmed)) return { valid: false, message: 'Invalid EAN-13 Modulo-10 check digit.' };
    return { valid: true };
  }
  if (!validateCode128(trimmed)) {
    return { valid: false, message: 'Code128 must be 3–36 printable ASCII characters.' };
  }
  return { valid: true };
}

/**
 * Builds an EAN-13 code with internal prefix "200" + 9-digit sequence + check digit.
 */
export function buildEan13FromSequence(nineDigitSeq: string): string {
  const padded = nineDigitSeq.replace(/\D/g, '').padStart(9, '0').slice(0, 9);
  const first12 = `200${padded}`;
  return `${first12}${calculateEan13CheckDigit(first12)}`;
}

/**
 * Generates a unique internal EAN-13 barcode (prefix "200").
 */
export function generateEan13(existingBarcodes: Set<string>): string {
  for (let attempt = 0; attempt < 500; attempt++) {
    const randomNine = String(Math.floor(100000000 + Math.random() * 900000000));
    const candidate = buildEan13FromSequence(randomNine);
    if (!existingBarcodes.has(candidate)) {
      return candidate;
    }
  }
  const fallbackSeq = String(Date.now()).slice(-9);
  return buildEan13FromSequence(fallbackSeq);
}

function sanitizePrefix(productName: string): string {
  const cleaned = productName
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, '')
    .trim();
  if (!cleaned) return 'ITEM';
  const words = cleaned.split(/\s+/).filter((w) => !['ORGANIC', 'FRESH', 'FARM', 'PURE', 'NATURAL', 'THE', 'AND'].includes(w));
  const target = words[0] || cleaned.split(/\s+/)[0];
  return target.slice(0, 4).padEnd(3, 'X');
}

function sanitizeWeight(weightValue: number | string, weightUnit: string): string {
  const num = String(weightValue).replace(/[^0-9.]/g, '') || '1';
  const unit = weightUnit.toUpperCase().replace(/[^A-Z]/g, '') || 'UNIT';
  return `${num}${unit}`;
}

/**
 * Generates an editable, readable SKU from product name and weight.
 */
export function generateSku(productName: string, weightValue: number | string, weightUnit: string): string {
  return `FC-${sanitizePrefix(productName)}-${sanitizeWeight(weightValue, weightUnit)}`;
}

/**
 * Generates a unique Code128 alphanumeric barcode (e.g. FC-RICE-1KG-8492).
 */
export function generateCode128(
  productName: string,
  weightValue: number | string,
  weightUnit: string,
  existingBarcodes: Set<string>
): string {
  const prefix = sanitizePrefix(productName);
  const weight = sanitizeWeight(weightValue, weightUnit);
  for (let attempt = 0; attempt < 500; attempt++) {
    const suffix = String(Math.floor(1000 + Math.random() * 9000));
    const candidate = `FC-${prefix}-${weight}-${suffix}`;
    if (!existingBarcodes.has(candidate)) {
      return candidate;
    }
  }
  return `FC-${prefix}-${weight}-${String(Date.now()).slice(-4)}`;
}

/** ITF14 is only for cartons. */
export type PrintedFormat = BarcodeFormat | 'ITF14';

/** Which bars a carton's code is printed with. */
export const cartonFormat = (code: string): PrintedFormat =>
  code.length === 13 ? 'EAN13' : 'ITF14';

export interface EncodedBarcode {
  bits: string;
  guardIndices?: Set<number>;
  format: PrintedFormat;
  value: string;
}

/**
 * Encodes a valid 13-digit EAN-13 string into a 95-module bitstring.
 */
export function encodeEan13(code: string): EncodedBarcode | null {
  const trimmed = code.trim();
  if (!validateEan13(trimmed)) return null;
  const firstDigit = Number(trimmed[0]);
  const parity = EAN_PARITY[firstDigit];
  let bits = '101'; // Left guard

  for (let i = 1; i <= 6; i++) {
    const digit = Number(trimmed[i]);
    bits += parity[i - 1] === 'L' ? EAN_L_CODES[digit] : EAN_G_CODES[digit];
  }

  bits += '01010'; // Center guard

  for (let i = 7; i <= 12; i++) {
    const digit = Number(trimmed[i]);
    bits += EAN_R_CODES[digit];
  }

  bits += '101'; // Right guard

  const guardIndices = new Set<number>([0, 1, 2, 45, 46, 47, 48, 49, 92, 93, 94]);
  return { bits, guardIndices, format: 'EAN13', value: trimmed };
}

function patternToBits(pattern: string): string {
  let out = '';
  for (let i = 0; i < pattern.length; i++) {
    const width = Number(pattern[i]);
    const isBar = i % 2 === 0;
    out += (isBar ? '1' : '0').repeat(width);
  }
  return out;
}

/**
 * Encodes printable ASCII text using Code 128 Set B with Mod-103 checksum.
 */
export function encodeCode128B(value: string): EncodedBarcode | null {
  const trimmed = value.trim();
  if (!validateCode128(trimmed)) return null;

  const codes: number[] = [START_B];
  let checksum = START_B;

  for (let i = 0; i < trimmed.length; i++) {
    const sym = trimmed.charCodeAt(i) - 32;
    codes.push(sym);
    checksum += sym * (i + 1);
  }

  codes.push(checksum % 103);
  codes.push(STOP_CODE);

  const bits = codes.map((c) => patternToBits(CODE128_PATTERNS[c])).join('');
  return { bits, format: 'CODE128', value: trimmed };
}

// Which two of the five bars (or gaps) of a digit are wide.
const ITF_WIDE = ['2,3', '0,4', '1,4', '0,1', '2,4', '0,2', '1,2', '3,4', '0,3', '1,3'];

/** Interleaved 2 of 5, for the 14 digits of a carton. */
function encodeItf14(value: string): EncodedBarcode | null {
  const digits = value.trim();
  if (digits.length !== 14 || !isGtin(digits)) return null;
  const width = (digit: string, place: number) =>
    ITF_WIDE[Number(digit)].includes(String(place)) ? 3 : 1;
  let bits = '1010';
  for (let i = 0; i < 14; i += 2) {
    // One digit is in the bars, the next one in the gaps between them.
    for (let place = 0; place < 5; place++) {
      bits += '1'.repeat(width(digits[i], place)) + '0'.repeat(width(digits[i + 1], place));
    }
  }
  return { bits: `${bits}11101`, format: 'ITF14', value: digits };
}

export function encodeBarcode(value: string, format: PrintedFormat): EncodedBarcode | null {
  if (format === 'ITF14') return encodeItf14(value);
  return format === 'EAN13' ? encodeEan13(value) : encodeCode128B(value);
}

/**
 * Groups consecutive '1' bits into merged horizontal bar runs for crisp SVG rendering.
 */
export function bitsToBarRuns(
  bits: string,
  guardIndices?: Set<number>
): { x: number; width: number; isGuard: boolean }[] {
  const runs: { x: number; width: number; isGuard: boolean }[] = [];
  let i = 0;
  while (i < bits.length) {
    if (bits[i] === '1') {
      const start = i;
      const isGuard = guardIndices ? guardIndices.has(i) : false;
      while (i < bits.length && bits[i] === '1' && (guardIndices ? guardIndices.has(i) === isGuard : true)) {
        i++;
      }
      runs.push({ x: start, width: i - start, isGuard });
    } else {
      i++;
    }
  }
  return runs;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Builds a standalone 2x1 inch (400x200 viewBox @ 200 DPI) thermal sticker SVG for download.
 */
export function buildThermalStickerSvg(params: {
  productName: string;
  weightLabel: string;
  sku: string;
  priceRupees: number;
  barcodeValue: string;
  barcodeFormat: BarcodeFormat;
}): string {
  const { productName, weightLabel, sku, priceRupees, barcodeValue, barcodeFormat } = params;
  const encoded = encodeBarcode(barcodeValue, barcodeFormat);
  const safeName = escapeXml(productName.length > 30 ? `${productName.slice(0, 29)}…` : productName);
  const safeMeta = escapeXml(`${weightLabel}  ·  ${sku}`);
  const safePrice = priceRupees > 0 ? escapeXml(`₹${priceRupees.toFixed(2)}`) : '';

  let barsSvg = '';
  let textSvg = '';

  if (encoded) {
    const quietZone = 8;
    const totalModules = encoded.bits.length + quietZone * 2;
    const barAreaWidth = 352;
    const barAreaX = 24;
    const barY = 74;
    const barHeight = 84;
    const guardExtra = 10;
    const moduleW = barAreaWidth / totalModules;

    const runs = bitsToBarRuns(encoded.bits, encoded.guardIndices);
    barsSvg = runs
      .map((r) => {
        const rx = (barAreaX + (r.x + quietZone) * moduleW).toFixed(3);
        const rw = (r.width * moduleW).toFixed(3);
        const rh = r.isGuard ? barHeight + guardExtra : barHeight;
        return `<rect x="${rx}" y="${barY}" width="${rw}" height="${rh}" fill="#0f172a"/>`;
      })
      .join('');

    const humanText =
      barcodeFormat === 'EAN13'
        ? `${barcodeValue[0]}  ${barcodeValue.slice(1, 7)}  ${barcodeValue.slice(7, 13)}`
        : barcodeValue;
    textSvg = `<text x="200" y="182" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="16" font-weight="500" letter-spacing="1.5" fill="#0f172a">${escapeXml(humanText)}</text>`;
  } else {
    textSvg = `<text x="200" y="128" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#dc2626">Invalid Barcode</text>`;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="2in" height="1in" viewBox="0 0 400 200">
  <rect x="0.5" y="0.5" width="399" height="199" rx="6" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>
  <text x="24" y="34" font-family="Plus Jakarta Sans, sans-serif" font-size="17" font-weight="700" fill="#0f172a">${safeName}</text>
  <text x="24" y="54" font-family="IBM Plex Mono, monospace" font-size="12" fill="#475569">${safeMeta}</text>
  <text x="376" y="42" text-anchor="end" font-family="Plus Jakarta Sans, sans-serif" font-size="22" font-weight="700" fill="#0f172a">${safePrice}</text>
  <line x1="24" y1="64" x2="376" y2="64" stroke="#e2e8f0" stroke-width="1"/>
  ${barsSvg}
  ${textSvg}
</svg>`;
}

// Some readers send a 12-digit UPC code, others the same code as 13 digits with a leading 0.
const normaliseBarcode = (value: string) =>
  value.trim().toUpperCase().replace(/^0(?=\d{12}$)/, '');

export function findByBarcode(
  variants: ProductVariant[],
  scanned: string
): ProductVariant | undefined {
  const code = normaliseBarcode(scanned);
  return variants.find((v) => normaliseBarcode(v.barcode_value) === code);
}

/** The item whose carton has this code. */
export const findByCarton = (variants: ProductVariant[], scanned: string) =>
  variants.find((v) => v.carton_barcode && v.carton_barcode === scanned.trim());
