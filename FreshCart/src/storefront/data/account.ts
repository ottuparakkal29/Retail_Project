import { supabase } from '@/lib/supabase';

export interface Account {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
}

export async function loadAccount(userId: string, email: string): Promise<Account> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, phone, address')
    .eq('auth_user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Your account could not be loaded. Please sign in again.');
  return {
    id: data.id,
    name: data.full_name ?? '',
    phone: data.phone ?? '',
    email,
    address: data.address ?? '',
  };
}

/** Only this device is signed out, even when offline. */
export function signOut() {
  void supabase.auth.signOut({ scope: 'local' });
}
