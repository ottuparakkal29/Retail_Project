import { errorMessage } from '@/inventory/api';
import { normalisePhone } from '@/inventory/utils/format';
import { supabase } from '@/lib/supabase';

export const MIN_PASSWORD_LENGTH = 6;
const LICENCES = 'business-licenses';
const MAX_LICENCE_BYTES = 5 * 1024 * 1024;

export const BUSINESS_TYPES = [
  'Retailer',
  'Wholesaler',
  'Distributor',
  'Manufacturer',
] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];
export const DISTRICTS = [
  'Alappuzha',
  'Ernakulam',
  'Idukki',
  'Kannur',
  'Kasaragod',
  'Kollam',
  'Kottayam',
  'Kozhikode',
  'Malappuram',
  'Palakkad',
  'Pathanamthitta',
  'Thiruvananthapuram',
  'Thrissur',
  'Wayanad',
];

/** The boxes of the shop form, named as in business_profiles. */
export interface ShopDetails {
  business_name: string;
  business_type: string;
  contact_name: string;
  contact_phone: string;
  license_number: string;
  gstin: string;
  fssai_number: string;
  district: string;
  taluk: string;
  village: string;
  address: string;
}

export const EMPTY_SHOP: ShopDetails = {
  business_name: '',
  business_type: '',
  contact_name: '',
  contact_phone: '',
  license_number: '',
  gstin: '',
  fssai_number: '',
  district: '',
  taluk: '',
  village: '',
  address: '',
};

/** What to fix in the shop form, or an empty text. */
export function shopProblem(shop: ShopDetails, licence: File | null): string {
  if (!shop.business_type) return 'Choose what kind of business you have.';
  if (shop.business_name.trim().length < 2) return 'Enter your business name.';
  if (shop.contact_name.trim().length < 2) return 'Enter the owner’s name.';
  if (!normalisePhone(shop.contact_phone)) return 'Enter a 10-digit phone number.';
  if (!shop.district) return 'Choose your district.';
  if (!shop.taluk) return 'Choose your taluk.';
  if (!shop.village) return 'Choose your village.';
  if (shop.address.trim().length < 5) return 'Enter your business address.';
  if (!shop.license_number.trim()) return 'Enter your licence number.';
  if (shop.gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/.test(shop.gstin.trim()))
    return 'That GST number is not right. It has 15 letters and numbers, like 32ABCDE1234F1Z5.';
  if (shop.fssai_number && !/^\d{14}$/.test(shop.fssai_number.trim()))
    return 'An FSSAI number has 14 digits.';
  if (!licence) return 'Add a photo or PDF of your licence.';
  if (licence.size > MAX_LICENCE_BYTES) return 'The licence file is too big. Use one under 5 MB.';
  if (!/^(image\/|application\/pdf$)/.test(licence.type))
    return 'The licence must be a photo or a PDF.';
  return '';
}

const cleaned = (shop: ShopDetails): ShopDetails => ({
  ...(Object.fromEntries(
    Object.entries(shop).map(([key, value]) => [key, value.trim()])
  ) as unknown as ShopDetails),
  contact_phone: normalisePhone(shop.contact_phone) ?? '',
});

/** Supabase's sign-in messages in plain words. */
export function accountProblem(error: unknown): string {
  const { code } = (error ?? {}) as { code?: string };
  if (code === 'invalid_credentials') return 'The email or password is not right.';
  if (code === 'user_already_exists' || code === 'email_exists')
    return 'This email already has an account. Sign in instead.';
  if (code === 'weak_password') return 'Choose a stronger password.';
  if (code === 'email_address_invalid') return 'That email address is not right.';
  if (code === 'over_request_rate_limit') return 'Too many tries. Wait a few minutes.';
  return errorMessage(error);
}

const cleanEmail = (email: string) => email.trim().toLowerCase();

/** Resolves to the account's id. */
export async function signIn(email: string, password: string): Promise<string> {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: cleanEmail(email),
    password,
  });
  if (error) throw error;
  return data.user.id;
}

/** The database makes the profile from these details. Resolves to null when the email address
 * must be confirmed before signing in. */
async function signUp(email: string, password: string, details: object): Promise<string | null> {
  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail(email),
    password,
    options: { data: details },
  });
  if (error) throw error;
  return data.session?.user.id ?? null;
}

export const signUpCustomer = (
  customer: { name: string; phone: string; address: string },
  email: string,
  password: string
) =>
  signUp(email, password, {
    account_type: 'customer',
    full_name: customer.name.trim(),
    phone: normalisePhone(customer.phone),
    address: customer.address.trim(),
  });

export function signUpShop(shop: ShopDetails, email: string, password: string) {
  const details = cleaned(shop);
  return signUp(email, password, {
    ...details,
    account_type: 'business',
    full_name: details.contact_name,
    phone: details.contact_phone,
    contact_email: cleanEmail(email),
  });
}

/** Only the shop and the admin can open the file. */
export async function uploadLicence(userId: string, file: File) {
  const name = file.name.replace(/[^\w.-]+/g, '_').slice(-80);
  const path = `${userId}/${Date.now()}-${name}`;
  const { error } = await supabase.storage
    .from(LICENCES)
    .upload(path, file, { contentType: file.type });
  if (error) throw error;
  const { error: pathError } = await supabase.rpc('set_business_license_path', { p_path: path });
  if (pathError) throw pathError;
}

export interface Application {
  status: 'pending' | 'approved' | 'rejected';
  /** What the shop may read back; its licence and GST numbers stay private. */
  shop: ShopDetails;
  /** Why the admin said no. */
  reason: string;
}

export interface AccountState {
  role: string;
  name: string;
  phone: string;
  /** null for an account that never asked for a shop. */
  application: Application | null;
}

export async function loadAccountState(userId: string): Promise<AccountState> {
  const [profile, business] = await Promise.all([
    supabase.from('profiles').select('role, full_name, phone').eq('id', userId).maybeSingle(),
    supabase
      .from('business_profiles')
      .select(
        'approval_status, business_name, business_type, contact_name, contact_phone, district, taluk, village, address'
      )
      .eq('user_id', userId)
      .maybeSingle(),
  ]);
  if (profile.error) throw profile.error;
  if (business.error) throw business.error;
  let application: Application | null = null;
  if (business.data) {
    const { approval_status: status, ...saved } = business.data;
    let reason = '';
    if (status === 'rejected') {
      // Without it the page still says that the answer was no.
      const { data } = await supabase
        .from('notifications')
        .select('message')
        .eq('user_id', userId)
        .eq('metadata->>decision', 'rejected')
        .order('created_at', { ascending: false })
        .limit(1);
      reason = data?.[0]?.message ?? '';
    }
    const known = Object.fromEntries(
      Object.entries(saved).map(([key, value]) => [key, value ?? ''])
    );
    application = { status, reason, shop: { ...EMPTY_SHOP, ...known } };
  }
  return {
    role: profile.data?.role ?? 'customer',
    name: profile.data?.full_name ?? '',
    phone: profile.data?.phone ?? '',
    application,
  };
}

/** The page an account belongs on. */
export const homeOf = ({ role, application }: AccountState) =>
  role === 'admin' || role === 'business' || application ? '/inventory' : '/';

/** Sends a signed-in account's shop to the admin, for the first time or again. */
export async function sendApplication(
  userId: string,
  email: string,
  shop: ShopDetails,
  licence: File,
  isAgain: boolean
) {
  const row = { ...cleaned(shop), contact_email: cleanEmail(email), approval_status: 'pending' };
  for (const key of ['gstin', 'fssai_number'] as const)
    if (!row[key]) (row as Record<string, unknown>)[key] = null;
  const { error } = isAgain
    ? await supabase.from('business_profiles').update(row).eq('user_id', userId)
    : await supabase.from('business_profiles').insert({ ...row, user_id: userId });
  if (error) throw error;
  await uploadLicence(userId, licence);
}

export async function loadTaluks(district: string): Promise<Map<string, string[]>> {
  const { data, error } = await supabase
    .from('kerala_locations')
    .select('taluk, village')
    .eq('district', district)
    .order('taluk')
    .order('village');
  if (error) throw error;
  const taluks = new Map<string, string[]>();
  for (const { taluk, village } of data) {
    if (!taluk || !village) continue;
    const villages = taluks.get(taluk) ?? [];
    if (!villages.includes(village)) taluks.set(taluk, [...villages, village]);
  }
  return taluks;
}

/** For the admin. */
export interface ShopApplication {
  id: string;
  business_name: string;
  business_type: string | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  license_number: string | null;
  gstin: string | null;
  fssai_number: string | null;
  district: string | null;
  address: string | null;
  license_document_path: string | null;
  created_at: string;
  approval_status: string;
}

export async function loadApplications(): Promise<ShopApplication[]> {
  const { data, error } = await supabase.rpc('admin_list_business_profiles');
  if (error) throw error;
  return data;
}

export async function reviewShop(id: string, approve: boolean, message: string) {
  const { error } = await supabase.rpc('admin_review_business', {
    p_business_id: id,
    p_decision: approve ? 'approved' : 'rejected',
    p_message: message.trim() || null,
  });
  if (error) throw error;
}

/** A link to the licence that works for a few minutes. */
export async function licenceLink(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from(LICENCES).createSignedUrl(path, 300);
  if (error) throw error;
  return data.signedUrl;
}
