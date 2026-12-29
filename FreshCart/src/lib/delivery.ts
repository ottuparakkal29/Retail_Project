import type { ReturnJob } from './returns';
import { supabase } from './supabase';

/** A point on the map. */
export interface Place {
  lat: number;
  lng: number;
}

/** A place, or null when either number is missing. */
export const toPlace = (lat?: number | null, lng?: number | null): Place | null =>
  lat == null || lng == null ? null : { lat, lng };

/** Kilometres in a straight line. */
export function distanceKm(a: Place, b: Place): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const formatDistance = (km: number) =>
  km < 1 ? `${Math.max(10, Math.round(km * 100) * 10)} m` : `${km.toFixed(1)} km`;

/** How much of the way from the shop is done, from 0 to 1. */
export function progress(shop: Place | null, home: Place | null, person: Place | null): number {
  if (!shop || !home || !person) return 0;
  const whole = distanceKm(shop, home);
  if (whole < 0.05) return 0;
  return Math.min(1, Math.max(0, 1 - distanceKm(person, home) / whole));
}

/** Opens directions in Google Maps, to the pin or else the written address. */
export const directionsUrl = (place: Place | null, address: string | null) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    place ? `${place.lat},${place.lng}` : (address ?? '')
  )}`;

async function call<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data as T;
}

// For the shop -----------------------------------------------------------------------------------

export interface DeliveryPerson {
  id: string;
  name: string;
  phone: string;
  vehicle_type: string | null;
  vehicle_number: string | null;
  /** Someone offline gets no new orders. */
  online: boolean;
  /** They have used their code. */
  joined: boolean;
  code: string | null;
  open_orders: number;
  done_today: number;
  done_products: number;
  earned_today: number;
  /** Only while they carry an order. */
  lat: number | null;
  lng: number | null;
  seen_at: string | null;
}

/** A home delivery that is packed, on the road, or was delivered today. */
export interface TeamOrder {
  id: string;
  order_number: string;
  status: 'preparing' | 'out_for_delivery' | 'delivered';
  staff_id: string | null;
  picked_up_at: string | null;
  customer_name: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  products: number;
  total: number;
  payment_method: string;
}

export const VEHICLES = [
  'Electric Scooter',
  'Scooter',
  'Motorcycle',
  'Bicycle',
  'Auto Rickshaw',
  'Car',
  'On Foot',
];

interface PersonDetails {
  name: string;
  phone: string;
  vehicleType: string | null;
  vehicleNumber: string | null;
}

export interface DeliveryTeam {
  /** The server's clock. */
  now: string;
  /** Home deliveries ordered today. */
  today: { orders: number; products: number; delivered: number; delivered_products: number };
  orders: TeamOrder[];
  shop_lat: number | null;
  shop_lng: number | null;
  people: DeliveryPerson[];
}

export const loadDeliveryTeam = () => call<DeliveryTeam>('get_delivery_team');
const personArgs = (details: PersonDetails) => ({
  p_name: details.name,
  p_phone: details.phone,
  p_vehicle_type: details.vehicleType,
  p_vehicle_number: details.vehicleNumber,
});
export const addDeliveryPerson = (details: PersonDetails) =>
  call<{ id: string; code: string }>('add_delivery_person', personArgs(details));
export const updateDeliveryPerson = (staffId: string, details: PersonDetails) =>
  call<void>('update_delivery_person', { p_staff_id: staffId, ...personArgs(details) });
/** Only the person can change it, not the shop. */
export const setDeliveryOnline = (staffId: string, online: boolean) =>
  call<void>('set_delivery_online', { p_staff_id: staffId, p_online: online });
export const resetDeliveryCode = (staffId: string) =>
  call<void>('reset_delivery_code', { p_staff_id: staffId });
export const removeDeliveryPerson = (staffId: string) =>
  call<void>('remove_delivery_person', { p_staff_id: staffId });
export const saveShopPin = ({ lat, lng }: Place) =>
  call<void>('set_shop_pin', { p_lat: lat, p_lng: lng });
/** Without a person the shop delivers it itself. */
export const assignDelivery = (orderId: string, staffId: string | null) =>
  call<void>('assign_delivery', { p_order_id: orderId, p_staff_id: staffId });

// For the delivery person ------------------------------------------------------------------------

export interface DeliveryShop {
  staff_id: string;
  name: string;
  /** Offline, the shop gives them no new orders. */
  online: boolean;
  shop_name: string;
  shop_address: string | null;
  shop_phone: string | null;
  shop_lat: number | null;
  shop_lng: number | null;
}

export interface DeliveryOrder {
  id: string;
  staff_id: string;
  order_number: string;
  status: 'out_for_delivery' | 'delivered';
  picked_up_at: string | null;
  delivered_at: string | null;
  customer_name: string | null;
  /** Only until the order is handed over. */
  customer_phone: string | null;
  address: string | null;
  notes: string | null;
  lat: number | null;
  lng: number | null;
  total: number;
  payment_method: string;
  payment_status: string;
  /** The delivery charge and the tip. */
  payout: number;
  items: { id: string; name: string; label: string | null; quantity: number; total: number }[];
}

export interface DeliveryDashboard {
  shops: DeliveryShop[];
  /** Open orders, then the ones delivered today. */
  orders: DeliveryOrder[];
  /** Items to collect or exchange, then the ones done today. */
  returns?: ReturnJob[];
}

export const loadDeliveryDashboard = () => call<DeliveryDashboard>('get_delivery_dashboard');
export const joinDeliveryTeam = (code: string) =>
  call<{ success: boolean; message?: string; staff_id?: string }>('join_delivery_team_with_code', {
    p_pairing_code: code,
  });
export const leaveDeliveryTeam = (staffId: string) =>
  call<void>('leave_delivery_team', { p_staff_id: staffId });
export const startDelivery = (orderId: string) =>
  call<void>('start_delivery', { p_order_id: orderId });
export const shareDeliveryLocation = (staffId: string, place: Place, accuracy: number) =>
  call<boolean>('share_delivery_location', {
    p_staff_id: staffId,
    p_lat: place.lat,
    p_lng: place.lng,
    p_accuracy: accuracy,
  });
export const stopDeliveryLocation = (staffId: string) =>
  call<void>('stop_delivery_location', { p_staff_id: staffId });

/** Finishes an order with the customer's code. Resolves to an error message, or null when done. */
export async function finishDelivery(orderId: string, code: string): Promise<string | null> {
  const [result] = await call<{ success: boolean; message: string }[]>('verify_delivery_otp', {
    p_order_id: orderId,
    p_otp: code,
  });
  return result?.success ? null : (result?.message ?? 'The order was not finished. Try again.');
}

// For the customer -------------------------------------------------------------------------------

export interface OrderTracking {
  shop_lat: number | null;
  shop_lng: number | null;
  home_lat: number | null;
  home_lng: number | null;
  picked_up_at: string | null;
  person_name: string | null;
  person_phone: string | null;
  lat: number | null;
  lng: number | null;
  /** When the place was last updated, and the time now, both by the server's clock. */
  seen_at: string | null;
  now: string;
}

export const loadOrderTracking = (orderId: string) =>
  call<OrderTracking | null>('get_order_tracking', { p_order_id: orderId });

/** What to tell someone whose place could not be read. */
export function locationProblem(error: GeolocationPositionError | null): string {
  if (!error) return 'This browser cannot give your location.';
  return error.code === error.PERMISSION_DENIED
    ? 'Location is blocked. Allow it for this site in your browser settings.'
    : 'Your location was not found. Turn on GPS and try again.';
}
