// One-time seed for "Das medical". Run from FreshCart: node scripts/seed-das-medical.mjs
// Auth: set SUPABASE_SERVICE_ROLE_KEY, or SEED_EMAIL + SEED_PASSWORD (Das medical owner login),
// in the environment or .env. RLS blocks anonymous writes.
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

function loadEnv(file) {
  try {
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch {}
}
loadEnv('.env');
loadEnv('.env.local');

const BUCKET = 'product-images'; // image_path format: `${business_id}/${timestamp}-${safeName}`
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const supabase = createClient(url, key, { auth: { persistSession: false } });

if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
  if (!process.env.SEED_EMAIL || !process.env.SEED_PASSWORD) {
    console.error(
      'Missing credentials: set SUPABASE_SERVICE_ROLE_KEY, or SEED_EMAIL and SEED_PASSWORD for the Das medical owner account.',
    );
    process.exit(1);
  }
  const { error } = await supabase.auth.signInWithPassword({
    email: process.env.SEED_EMAIL,
    password: process.env.SEED_PASSWORD,
  });
  if (error) throw error;
}

const categories = [
  ['Medicines & Relief', 'medicines-relief'],
  ['First Aid & Surgical', 'first-aid-surgical'],
  ['Personal & Baby Care', 'personal-baby-care'],
  ['Health Devices', 'health-devices'],
];

const products = [
  ['Paracetamol 650mg Tablets (15 Tabs)', 32, 38, 'strip', 120, 'medicines-relief', 'paracetamol tablets blister'],
  ['Vitamin C + Zinc Immunity Chewable (30 Tabs)', 145, 180, 'bottle', 65, 'medicines-relief', 'vitamin C tablets bottle'],
  ['Ayurvedic Tulsi & Honey Cough Syrup 100ml', 95, 115, '100 ml', 50, 'medicines-relief', 'medicine syrup bottle'],
  ['Antiseptic Liquid Disinfectant 250ml', 110, 130, '250 ml', 40, 'first-aid-surgical', 'antiseptic liquid bottle'],
  ['Complete Home First Aid Emergency Kit', 449, 550, 'box', 18, 'first-aid-surgical', 'first aid kit'],
  ['Sterile Cotton Roll & Elastic Crepe Bandage Pack', 85, 105, 'pack', 75, 'first-aid-surgical', 'bandage'],
  ['Digital Clinical Fever Thermometer', 199, 260, 'piece', 30, 'health-devices', 'digital thermometer'],
  ['Fingertip Pulse Oximeter LED Display', 699, 950, 'piece', 15, 'health-devices', 'pulse oximeter fingertip'],
  ['Advanced Moisturizing Hand Sanitizer 500ml', 135, 175, '500 ml', 55, 'personal-baby-care', 'hand sanitizer bottle'],
  ['Gentle Baby Lotion & Mild Cleansing Wash Combo', 275, 340, 'combo', 28, 'personal-baby-care', 'baby lotion bottle'],
];

// Minimal solid-color PNG fallback.
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function generatedPng(i) {
  const w = 400, h = 400;
  const colors = [[46, 160, 120], [60, 130, 200], [220, 110, 90], [150, 100, 200], [230, 170, 60]];
  const [r, g, b] = colors[i % colors.length];
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const o = y * (w * 3 + 1);
    for (let x = 0; x < w; x++) {
      const shade = 1 - (y / h) * 0.25;
      raw[o + 1 + x * 3] = r * shade;
      raw[o + 2 + x * 3] = g * shade;
      raw[o + 3 + x * 3] = b * shade;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const UA = { 'User-Agent': 'FreshCartSeed/1.0 (one-time catalog seed)' };

// Searches Wikimedia Commons and downloads the first usable jpeg/png photo.
async function getImage(query, i) {
  try {
    const api =
      'https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search' +
      `&gsrnamespace=6&gsrlimit=8&gsrsearch=${encodeURIComponent(query + ' filetype:bitmap')}` +
      '&prop=imageinfo&iiprop=url|mime&iiurlwidth=600';
    const json = await (await fetch(api, { headers: UA, signal: AbortSignal.timeout(20000) })).json();
    const pages = Object.values(json.query?.pages ?? {}).sort((a, b) => a.index - b.index);
    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info || !['image/jpeg', 'image/png'].includes(info.mime)) continue;
      const res = await fetch(info.thumburl || info.url, { headers: UA, signal: AbortSignal.timeout(30000) });
      const type = res.headers.get('content-type') ?? '';
      if (!res.ok || !type.startsWith('image/')) continue;
      const data = Buffer.from(await res.arrayBuffer());
      if (data.length > 4.5 * 1024 * 1024) continue;
      return { data, type, ext: type.includes('png') ? 'png' : 'jpg' };
    }
  } catch {}
  console.warn(`No photo found for "${query}", using generated image.`);
  return { data: generatedPng(i), type: 'image/png', ext: 'png' };
}

const { data: shop, error: shopErr } = await supabase
  .from('business_profiles')
  .select('id, business_name')
  .ilike('business_name', '%das%')
  .limit(1)
  .maybeSingle();
if (shopErr) throw shopErr;
if (!shop) throw new Error('"Das medical" not found in business_profiles.');
console.log(`Shop: ${shop.business_name} (${shop.id})`);

const categoryIds = {};
for (const [name, slug] of categories) {
  const { data: existing, error: selErr } = await supabase
    .from('categories')
    .select('id')
    .eq('business_id', shop.id)
    .eq('slug', slug)
    .maybeSingle();
  if (selErr) throw selErr;
  if (existing) {
    categoryIds[slug] = existing.id;
    continue;
  }
  const { data, error } = await supabase
    .from('categories')
    .insert({ business_id: shop.id, name, slug, is_active: true })
    .select('id')
    .single();
  if (error) throw error;
  categoryIds[slug] = data.id;
}
console.log('Categories ready.');

for (const [i, [name, price, mrp, unit, stock, slug, tags]] of products.entries()) {
  const { data: dup } = await supabase
    .from('products')
    .select('id, image_path')
    .eq('business_id', shop.id)
    .eq('name', name)
    .maybeSingle();
  const img = await getImage(tags, i);
  const imagePath = `${shop.id}/${Date.now()}-${slug}-${i + 1}.${img.ext}`;
  const { error: upErr } = await supabase.storage
    .from(BUCKET)
    .upload(imagePath, img.data, { contentType: img.type, upsert: false });
  if (upErr) throw upErr;
  if (dup) {
    const { error } = await supabase.from('products').update({ image_path: imagePath }).eq('id', dup.id);
    if (error) throw error;
    if (dup.image_path) await supabase.storage.from(BUCKET).remove([dup.image_path]);
    console.log(`Updated image: ${name} -> ${imagePath}`);
    continue;
  }
  const { error } = await supabase.from('products').insert({
    business_id: shop.id,
    category_id: categoryIds[slug],
    name,
    price,
    compare_at_price: mrp,
    unit,
    stock_quantity: stock,
    image_path: imagePath,
    is_active: true,
  });
  if (error) throw error;
  console.log(`Added: ${name} -> ${imagePath}`);
}
console.log('Done.');
