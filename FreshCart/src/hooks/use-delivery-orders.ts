import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import {
  fetchAssignedDeliveryOrders,
  type DeliveryPartner,
  getOrderErrorMessage,
  subscribeToOrderChanges,
  verifyDeliveryOtp,
  type Order,
  type OrderFeedback,
} from '@/lib/orders';
import { supabase } from '@/lib/supabase';

export function useDeliveryOrders() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [partner, setPartner] = useState<DeliveryPartner | null>(null);
  const staffKey = partner?.ids.join(',') ?? '';
  const [status, setStatus] = useState<'loading' | 'signed-out' | 'unlinked' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState<OrderFeedback | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session?.user) {
        setStatus('signed-out');
        return;
      }
      const result = await fetchAssignedDeliveryOrders(data.session.user.id);
      setPartner(result.staff);
      setOrders(result.orders);
      setStatus(result.staff ? 'ready' : 'unlinked');
      setError('');
    } catch (loadError) {
      setStatus('error');
      setError(getOrderErrorMessage(loadError, 'Unable to load assigned deliveries.'));
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void load();
    const timer = setInterval(() => void load(), 30000);
    return () => clearInterval(timer);
  }, [load]));

  useFocusEffect(useCallback(() => {
    if (!staffKey) return;
    const unsubscribers = staffKey.split(',').map((id) => subscribeToOrderChanges(`delivery_staff_id=eq.${id}`, () => void load()));
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe?.());
  }, [load, staffKey]));

  const verify = useCallback(async (order: Order, otp: string) => {
    setVerifyingId(order.id);
    setFeedback(null);
    try {
      const result = await verifyDeliveryOtp(order.id, otp);
      setFeedback({ tone: result.success ? 'success' : 'error', text: result.message });
      if (result.success) await load();
    } catch (verifyError) {
      setFeedback({ tone: 'error', text: getOrderErrorMessage(verifyError, 'Unable to verify the delivery code.') });
    } finally {
      setVerifyingId(null);
    }
  }, [load]);

  return { orders, partner, status, error, feedback, dismissFeedback: () => setFeedback(null), verify, verifyingId, refresh: load };
}
