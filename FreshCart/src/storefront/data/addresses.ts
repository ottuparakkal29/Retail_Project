import { supabase } from '@/lib/supabase';

export interface NewAddress {
  label: string;
  recipient: string;
  /** 10 digits. */
  phone: string;
  line: string;
  landmark: string;
  pincode: string;
}

export interface SavedAddress extends NewAddress {
  id: string;
}

const COLUMNS = 'id, label, recipient, phone, line, landmark, pincode';

export async function loadAddresses(customerId: string): Promise<SavedAddress[]> {
  const { data, error } = await supabase
    .from('customer_addresses')
    .select(COLUMNS)
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}

export async function saveAddress(customerId: string, address: NewAddress): Promise<SavedAddress> {
  const { data, error } = await supabase
    .from('customer_addresses')
    .insert({ ...address, customer_id: customerId })
    .select(COLUMNS)
    .single();
  if (error) throw error;
  return data;
}

export async function removeAddress(id: string) {
  const { error } = await supabase.from('customer_addresses').delete().eq('id', id);
  if (error) throw error;
}

export const formatAddress = (address: NewAddress) =>
  [address.line, address.landmark, address.pincode].filter(Boolean).join(', ');
