import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText as Text } from '@/components/app-text';
import { getErrorMessage } from '@/lib/errors';
import {
  PRODUCT_REQUEST_COLUMNS,
  formatLocation,
  type ProductRequest,
} from '@/lib/product-requests';
import { supabase } from '@/lib/supabase';

type Props = {
  businessId: string;
  district: string | null;
  taluk: string | null;
  village: string | null;
};

const GREEN = '#138a39';

function matchRank(request: ProductRequest, area: Omit<Props, 'businessId'>) {
  if (request.village && request.village === area.village) return 0;
  if (request.taluk && request.taluk === area.taluk) return 1;
  if (request.district && request.district === area.district) return 2;
  return 3;
}

export function CustomerRequestsPanel({ businessId, district, taluk, village }: Props) {
  const [requests, setRequests] = useState<ProductRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatingId, setUpdatingId] = useState('');

  const load = useCallback(async () => {
    const { data, error: loadError } = await supabase
      .from('product_requests')
      .select(PRODUCT_REQUEST_COLUMNS)
      .eq('status', 'open')
      .order('created_at', { ascending: false })
      .limit(30);
    if (loadError) throw loadError;
    const rows = (data ?? []) as ProductRequest[];
    const area = { district, taluk, village };
    // Array.sort is stable, so newest-first order is kept within each rank.
    setRequests(rows.sort((a, b) => matchRank(a, area) - matchRank(b, area)).slice(0, 10));
  }, [district, taluk, village]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    load()
      .catch((loadError: unknown) => {
        if (active) setError(getErrorMessage(loadError, 'Unable to load customer requests.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [load]);

  async function markFulfilled(request: ProductRequest) {
    setUpdatingId(request.id);
    setError('');
    try {
      const { data, error: updateError } = await supabase
        .from('product_requests')
        .update({ status: 'fulfilled', fulfilled_by_business_id: businessId })
        .eq('id', request.id)
        .eq('status', 'open')
        .select('id');
      if (updateError) throw updateError;
      if (!data?.length) setError('This request was already fulfilled or is no longer available.');
      await load();
    } catch (updateError) {
      setError(getErrorMessage(updateError, 'Unable to update this request.'));
    } finally {
      setUpdatingId('');
    }
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Customer Requests</Text>
      <Text style={styles.subtitle}>Products nearby customers couldn’t find.</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading ? (
        <Text style={styles.subtitle}>Loading requests…</Text>
      ) : requests.length ? (
        requests.map((request) => {
          const nearby = matchRank(request, { district, taluk, village }) < 3;
          return (
            <View key={request.id} style={[styles.row, nearby && styles.rowNearby]}>
              <View style={styles.rowCopy}>
                <Text style={styles.name}>{request.product_name}</Text>
                {request.notes ? <Text style={styles.subtitle}>{request.notes}</Text> : null}
                <Text style={styles.subtitle}>
                  ⌖ {formatLocation([request.village, request.taluk, request.district]) || 'Kerala'}
                </Text>
              </View>
              {nearby ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>Your area</Text>
                </View>
              ) : null}
              <Pressable
                accessibilityRole="button"
                disabled={updatingId === request.id}
                onPress={() => void markFulfilled(request)}
                style={({ pressed }) => [styles.button, (pressed || updatingId === request.id) && styles.pressed]}>
                <Text style={styles.buttonText}>We Have This / Mark Fulfilled</Text>
              </Pressable>
            </View>
          );
        })
      ) : (
        <Text style={styles.subtitle}>No open requests right now.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10, padding: 16, marginBottom: 16, borderRadius: 14, backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#e2e9e3' },
  title: { color: '#17331e', fontSize: 16, fontWeight: '800' },
  subtitle: { color: '#718073', fontSize: 12 },
  error: { color: '#b3261e', fontSize: 12 },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, padding: 10, borderRadius: 10, backgroundColor: '#f8faf8' },
  rowNearby: { backgroundColor: '#f0f8ee', borderWidth: 1, borderColor: '#cfe2d1' },
  rowCopy: { flex: 1, minWidth: 160, gap: 2 },
  name: { color: '#17331e', fontSize: 14, fontWeight: '700' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: '#e3f5e6' },
  badgeText: { color: '#0e6b2c', fontSize: 10, fontWeight: '700' },
  button: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, backgroundColor: GREEN },
  buttonText: { color: '#ffffff', fontSize: 11, fontWeight: '700' },
  pressed: { opacity: 0.6 },
});
