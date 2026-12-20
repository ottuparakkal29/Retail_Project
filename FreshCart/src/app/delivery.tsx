import { useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText as Text } from '@/components/app-text';
import { useLanguage } from '@/context/LanguageContext';
import { OrderItemsList } from '@/components/order-parts';
import { Palette } from '@/constants/palette';
import { useNavigationState } from '@/contexts/navigation-context';
import { useDeliveryOrders } from '@/hooks/use-delivery-orders';
import { formatCurrency } from '@/lib/format';
import { getOrderErrorMessage, leaveDeliveryTeam } from '@/lib/orders';
import { supabase } from '@/lib/supabase';

type DeliveryOrder = ReturnType<typeof useDeliveryOrders>['orders'][number];

export default function DeliveryScreen() {
  const { orders, partner, status, error, feedback, dismissFeedback, verify, verifyingId, refresh } = useDeliveryOrders();
  const { t } = useLanguage();
  const { setAuthRequest } = useNavigationState();
  const [enteredOtp, setEnteredOtp] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<'active' | 'completed'>('active');
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinMessage, setJoinMessage] = useState('');
  const [joinedShop, setJoinedShop] = useState('');
  const active = orders.filter((order) => order.status !== 'delivered' && order.status !== 'cancelled' && order.status !== 'rejected');
  const completed = orders.filter((order) => !active.includes(order));

  async function joinTeam() {
    if (code.length !== 6) {
      setJoinMessage('Enter the 6-digit code from your shopkeeper.');
      return;
    }
    setJoining(true);
    setJoinMessage('');
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        setJoinMessage('Please sign in first.');
        return;
      }
      const { data, error: rpcError } = await supabase.rpc('join_delivery_team_with_code', { p_pairing_code: code });
      if (rpcError) throw rpcError;
      const result = (data ?? {}) as { success?: boolean; message?: string; business_name?: string; shop_name?: string };
      if (result.success !== true) {
        setJoinMessage(result.message || 'Invalid or expired code. Please check with your shopkeeper.');
        return;
      }
      setJoinedShop(result.business_name || result.shop_name || 'your shop');
      setCode('');
      await refresh();
    } catch (joinError) {
      setJoinMessage(getOrderErrorMessage(joinError, 'Unable to join the delivery team.'));
    } finally {
      setJoining(false);
    }
  }

  async function leaveShop() {
    try {
      const { data } = await supabase.auth.getSession();
      if (data.session?.user) await leaveDeliveryTeam(data.session.user.id);
      setJoinedShop('');
      await refresh();
    } catch (leaveError) {
      setJoinMessage(getOrderErrorMessage(leaveError, 'Unable to leave this shop.'));
    }
  }

  if (status === 'loading') return <SafeAreaView style={styles.center}><ActivityIndicator color={Palette.green} /></SafeAreaView>;
  if (status === 'signed-out') {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={[styles.title, { flexShrink: 1 }]}>Become a Delivery Partner</Text>
        <Text style={styles.message}>Sign in or create a customer account to join a shop as a delivery partner.</Text>
        <Pressable onPress={() => { setAuthRequest('login'); router.replace('/'); }} style={styles.button}>
          <Text style={styles.buttonText}>Sign in or Create a Customer Account to Join as a Delivery Partner</Text>
        </Pressable>
      </SafeAreaView>
    );
  }
  if (status === 'error') {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={[styles.title, { flexShrink: 1 }]}>{t('somethingWentWrong')}</Text>
        <Text style={styles.message}>{error}</Text>
        <Pressable onPress={() => void refresh()} style={styles.button}><Text style={styles.buttonText}>Try again</Text></Pressable>
      </SafeAreaView>
    );
  }
  if (status === 'unlinked' || !partner) {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={[styles.title, { flexShrink: 1 }]}>Become a Delivery Partner</Text>
        <Text style={styles.message}>Enter the 6-digit pairing code your shop owner gave you. You can keep using your customer account as usual.</Text>
        <View style={styles.linkBox}>
          <TextInput keyboardType="number-pad" maxLength={6} onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))} placeholder="Enter 6-digit code from shopkeeper" placeholderTextColor="#8b958d" style={[styles.linkInput, styles.codeInput]} value={code} />
          <Pressable disabled={joining || code.length !== 6} onPress={() => void joinTeam()} style={[styles.button, (joining || code.length !== 6) && styles.disabled]}>
            {joining ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.buttonText}>Verify Code & Join Shop</Text>}
          </Pressable>
          {joinMessage ? <Text style={[styles.message, { color: Palette.danger }]}>{joinMessage}</Text> : null}
        </View>
      </SafeAreaView>
    );
  }

  const shown = tab === 'active' ? active : completed;
  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        {joinedShop ? <View style={styles.feedback}><Text style={styles.feedbackText}>✓ Joined {joinedShop}!</Text></View> : null}
        <View style={styles.header}>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>{t('deliveryPartner').toUpperCase()}</Text>
            <Text style={styles.title}>Hi, {partner.name}</Text>
            <Text style={styles.subtitle}>Delivering for {partner.shopNames.join(', ') || 'your shop'}</Text>
          </View>
          <Pressable onPress={() => void leaveShop()}><Text style={styles.back}>Switch / Leave Shop</Text></Pressable>
        </View>
        {joinMessage ? <Text style={[styles.message, { color: Palette.danger }]}>{joinMessage}</Text> : null}
        {feedback ? <Pressable onPress={dismissFeedback} style={[styles.feedback, feedback.tone === 'error' && styles.feedbackError]}><Text style={[styles.feedbackText, feedback.tone === 'error' && styles.feedbackErrorText]}>{feedback.tone === 'success' ? '✓ ' : ''}{feedback.text}</Text></Pressable> : null}
        <View style={styles.tabs}>
          {([['active', `Active Deliveries (${active.length})`], ['completed', `Completed Deliveries (${completed.length})`]] as const).map(([key, label]) => (
            <Pressable key={key} onPress={() => setTab(key)} style={[styles.tab, tab === key && styles.tabSelected]}>
              <Text style={[styles.tabText, { flexShrink: 1 }, tab === key && styles.tabTextSelected]}>{label}</Text>
            </Pressable>
          ))}
        </View>
        {shown.length === 0 ? <Text style={styles.message}>{tab === 'active' ? 'No active deliveries right now.' : 'No completed deliveries yet.'}</Text> : shown.map((order) => (
          <OrderCard key={order.id} order={order} otp={enteredOtp[order.id] ?? ''} setOtp={(value) => setEnteredOtp((current) => ({ ...current, [order.id]: value.replace(/\D/g, '').slice(0, 4) }))} verify={verify} verifying={verifyingId === order.id} />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

function OrderCard({ order, otp, setOtp, verify, verifying }: {
  order: DeliveryOrder; otp: string; setOtp: (value: string) => void;
  verify: (order: DeliveryOrder, otp: string) => void; verifying: boolean;
}) {
  const isActive = order.status === 'out_for_delivery' || order.status === 'preparing' || order.status === 'accepted';
  const paid = order.paymentMethod !== 'cod';
  const { t } = useLanguage();
  return (
    <View style={styles.card}>
      <Text style={styles.orderNumber}>{order.orderNumber}</Text>
      <Text style={styles.shop}>🏪 {order.shopName}</Text>
      <Pressable accessibilityRole="button" disabled={!order.customerPhone} onPress={() => Linking.openURL(`tel:${order.customerPhone.replace(/[^\d+]/g, '')}`).catch(() => undefined)}>
        <Text style={styles.customer}>{order.customerName || 'Customer'} · 📞 {order.customerPhone || 'No phone'}</Text>
      </Pressable>
      <Text style={styles.address}>📍 {order.deliveryAddress || 'Store pickup'}</Text>
      <OrderItemsList items={order.items} emptyLabel="No item details available." />
      <View style={styles.totalRow}>
        <Text style={styles.total}>Total {formatCurrency(order.totalAmount)}</Text>
        <View style={[styles.badge, paid ? styles.badgePaid : styles.badgeCash]}><Text style={[styles.badgeText, paid ? styles.badgePaidText : styles.badgeCashText]}>{paid ? 'Paid Online' : 'Cash to Collect'}</Text></View>
      </View>
      {isActive ? (
        <View style={styles.verifyBox}>
          <Text style={[styles.verifyTitle, { flexShrink: 1 }]}>{t('customerVerification')}</Text>
                    <Text style={[styles.verifyHint, { flexShrink: 1 }]}>{t('deliveryCodeHint')}</Text>
          <TextInput keyboardType="number-pad" maxLength={4} onChangeText={setOtp} placeholder="••••" placeholderTextColor="#b6c2b8" style={styles.otpInput} value={otp} />
          <Pressable disabled={otp.length !== 4 || verifying} onPress={() => verify(order, otp)} style={[styles.verifyButton, (otp.length !== 4 || verifying) && styles.disabled]}>
            <Text style={styles.verifyButtonText}>{verifying ? 'Checking…' : 'Verify Code & Mark Delivered'}</Text>
          </Pressable>
        </View>
      ) : <Text style={styles.doneText}>{order.status === 'delivered' ? '✓ Delivered' : `Order ${order.status}`}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#fbfcfb' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  page: { width: '100%', maxWidth: 850, alignSelf: 'center', gap: 14, padding: 20, paddingBottom: 110 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  headerCopy: { flex: 1, gap: 2 },
  eyebrow: { color: Palette.green, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  title: { color: Palette.text, fontSize: 26, fontWeight: '900', textAlign: 'center' },
  subtitle: { color: Palette.muted, fontSize: 12 },
  back: { color: Palette.darkGreen, fontSize: 12, fontWeight: '800' },
  message: { color: Palette.muted, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  button: { minHeight: 44, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: Palette.green },
  buttonText: { color: '#ffffff', fontSize: 12, fontWeight: '800' },
  disabled: { opacity: 0.5 },
  linkBox: { width: '100%', maxWidth: 380, gap: 10 },
  linkInput: { minHeight: 46, paddingHorizontal: 14, borderWidth: 1, borderColor: '#d5e0d6', borderRadius: 12, color: Palette.text, fontSize: 13, backgroundColor: Palette.surface },
  codeInput: { minHeight: 64, borderWidth: 2, borderColor: Palette.green, fontSize: 24, fontWeight: '900', letterSpacing: 6, textAlign: 'center' },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Palette.border, borderRadius: 21, backgroundColor: Palette.surface },
  tabSelected: { borderColor: Palette.green, backgroundColor: Palette.green },
  tabText: { color: Palette.darkGreen, fontSize: 11, fontWeight: '800' },
  tabTextSelected: { color: '#ffffff' },
  card: { gap: 8, padding: 15, borderWidth: 1, borderColor: Palette.border, borderRadius: 16, backgroundColor: Palette.surface },
  orderNumber: { color: Palette.text, fontSize: 15, fontWeight: '900' },
  shop: { color: Palette.darkGreen, fontSize: 12, fontWeight: '700' },
  customer: { color: Palette.darkGreen, fontSize: 12, fontWeight: '700', textDecorationLine: 'underline' },
  address: { color: Palette.muted, fontSize: 12, lineHeight: 17 },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  total: { color: Palette.text, fontSize: 14, fontWeight: '900' },
  badge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12 },
  badgeCash: { backgroundColor: '#fff4e0' },
  badgePaid: { backgroundColor: '#eaf7e9' },
  badgeText: { fontSize: 10, fontWeight: '800' },
  badgeCashText: { color: '#b26a00' },
  badgePaidText: { color: Palette.darkGreen },
  verifyBox: { gap: 8, padding: 14, alignItems: 'center', borderWidth: 1, borderColor: '#cfe5d0', borderRadius: 14, backgroundColor: '#f3fbf3' },
  verifyTitle: { color: Palette.darkGreen, fontSize: 13, fontWeight: '900' },
  verifyHint: { color: Palette.muted, fontSize: 11 },
  otpInput: { width: 180, minHeight: 60, borderWidth: 2, borderColor: Palette.green, borderRadius: 14, backgroundColor: '#ffffff', color: Palette.text, fontSize: 32, fontWeight: '900', letterSpacing: 12, textAlign: 'center' },
  verifyButton: { alignSelf: 'stretch', minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 23, backgroundColor: '#1f9d3a' },
  verifyButtonText: { color: '#ffffff', fontSize: 13, fontWeight: '900' },
  doneText: { color: Palette.darkGreen, fontSize: 12, fontWeight: '800' },
  feedback: { padding: 12, borderRadius: 10, backgroundColor: '#eaf7e9' },
  feedbackError: { backgroundColor: '#fff0ee' },
  feedbackText: { color: Palette.darkGreen, fontSize: 12, fontWeight: '700' },
  feedbackErrorText: { color: Palette.danger },
});
