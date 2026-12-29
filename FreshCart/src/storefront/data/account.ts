import { supabase } from '@/lib/supabase';

export interface Account {
  id: string;
  /** Of the sign-in; its files are kept under this name. */
  userId: string;
  role: string;
  /** Empty until they choose one. */
  username: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  avatarPath: string | null;
  /** Works for a day. */
  avatarUrl: string | null;
}

const PHOTOS = 'profile-photos';
const LINK_SECONDS = 86400;

export async function loadAccount(userId: string, email: string): Promise<Account> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, role, username, full_name, phone, address, avatar_path')
    .eq('auth_user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Your account could not be loaded. Please sign in again.');
  let avatarUrl: string | null = null;
  if (data.avatar_path) {
    // Without the photo the first letter of the name shows.
    const { data: link } = await supabase.storage
      .from(PHOTOS)
      .createSignedUrl(data.avatar_path, LINK_SECONDS);
    avatarUrl = link?.signedUrl ?? null;
  }
  return {
    id: data.id,
    userId,
    role: data.role ?? 'customer',
    username: data.username ?? '',
    name: data.full_name ?? '',
    phone: data.phone ?? '',
    email,
    address: data.address ?? '',
    avatarPath: data.avatar_path,
    avatarUrl,
  };
}

/** `photo` is a new one; null takes it away, undefined keeps it. */
export async function saveProfile(
  account: Account,
  {
    username,
    name,
    phone,
    photo,
  }: { username: string; name: string; phone: string; photo: Blob | null | undefined }
) {
  let path = photo === null ? null : account.avatarPath;
  if (photo) {
    path = `${account.userId}/${crypto.randomUUID()}.jpg`;
    const { error } = await supabase.storage
      .from(PHOTOS)
      .upload(path, photo, { contentType: 'image/jpeg' });
    if (error) throw error;
  }
  const { error } = await supabase.rpc('save_my_profile', {
    p_username: username,
    p_full_name: name,
    p_phone: phone,
    p_avatar_path: path,
  });
  if (error) throw error;
  // Nobody can see the old photo any more; one that stays behind does no harm.
  if (account.avatarPath && account.avatarPath !== path)
    await supabase.storage.from(PHOTOS).remove([account.avatarPath]);
}

/** Only this device is signed out, even when offline. */
export function signOut() {
  void supabase.auth.signOut({ scope: 'local' });
}
