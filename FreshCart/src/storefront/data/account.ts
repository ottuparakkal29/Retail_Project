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

export async function signIn(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) throw error;
}

/** Resolves to false when the email address must be confirmed before signing in. */
export async function createAccount(
  name: string,
  phone: string,
  email: string,
  password: string
): Promise<boolean> {
  const { data, error } = await supabase.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: { data: { full_name: name, phone } },
  });
  if (error) throw error;
  return !!data.session;
}

/** Only this device is signed out, even when offline. */
export function signOut() {
  void supabase.auth.signOut({ scope: 'local' });
}
