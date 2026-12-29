import { supabase } from '@/lib/supabase';

export interface NewAddress {
  label: string;
  recipient: string;
  /** 10 digits. */
  phone: string;
  line: string;
  landmark: string;
  /** Older addresses, and those typed at the checkout, have none. */
  city: string;
  pincode: string;
  /** Where it is on the map. Older addresses, and customers who skip it, have none. */
  lat: number | null;
  lng: number | null;
  /** Helps to find the pin, for example "Main gate". */
  pin_note: string;
}

export interface SavedAddress extends NewAddress {
  id: string;
}

const COLUMNS = 'id, label, recipient, phone, line, landmark, city, pincode, lat, lng, pin_note';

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

export async function updateAddress(
  id: string,
  values: Partial<NewAddress>
): Promise<SavedAddress> {
  const { data, error } = await supabase
    .from('customer_addresses')
    .update(values)
    .eq('id', id)
    .select(COLUMNS)
    .single();
  if (error) throw error;
  return data;
}

export async function removeAddress(id: string) {
  const { error } = await supabase.from('customer_addresses').delete().eq('id', id);
  if (error) throw error;
}

/** The longest address an order takes. */
const MAX_ADDRESS = 500;

export function formatAddress(address: NewAddress): string {
  const { line, landmark, city, pincode, pin_note: note } = address;
  const text = [line, landmark, city, pincode].filter(Boolean).join(', ');
  const full = note ? `${text} (${note})` : text;
  return full.length <= MAX_ADDRESS ? full : text.slice(0, MAX_ADDRESS);
}
