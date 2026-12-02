import { useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText as Text } from '@/components/app-text';
import { OrderItemsList } from '@/components/order-parts';
import { Palette } from '@/constants/palette';
import { useDeliveryOrders } from '@/hooks/use-delivery-orders';
import { formatCurrency } from '@/lib/format';

export default function DeliveryScreen() {
  const { orders, status, error, feedback, dismissFeedback, verify, verifyingId, refresh } = useDeliveryOrders();
  const [enteredOtp, setEnteredOtp] = useState<Record<string, string>>({});
  const active = orders.filter((order) => order.status !== 'delivered' && order.status !== 'cancelled' && order.status !== 'rejected');
  const completed = orders.filter((order) => !active.includes(order));

  if (status === 'loading') return <SafeAreaView style={styles.center}><ActivityIndicator color={Palette.green} /></SafeAreaView>;
  if (status !== 'ready') {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={styles.title}>{status === 'signed-out' ? 'Sign in to enter Delivery Partner mode' : 'Delivery account not linked'}</Text>
        <Text style={styles.message}>{error || 'Ask the shop owner to add your phone number to the Delivery Team, then sign in again.'}</Text>
        <Pressable onPress={() => status === 'signed-out' ? router.replace('/') : void refresh()} style={styles.button}><Text style={styles.buttonText}>{status === 'signed-out' ? 'Back to sign in' : 'Check again'}</Text></Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.header}><View><Text style={styles.eyebrow}>DELIVERY PARTNER</Text><Text style={styles.title}>My deliveries</Text></View><Pressable onPress={() => router.replace('/profile')}><Text style={styles.back}>Profile</Text></Pressable></View>
        {feedback ? <Pressable onPress={dismissFeedback} style={[styles.feedback, feedback.tone === 'error' && styles.feedbackError]}><Text style={styles.feedbackText}>{feedback.text}</Text></Pressable> : null}
        <DeliveryGroup title="Active Deliveries" orders={active} enteredOtp={enteredOtp} setEnteredOtp={setEnteredOtp} verify={verify} verifyingId={verifyingId} />
        <DeliveryGroup title="Completed" orders={completed} enteredOtp={enteredOtp} setEnteredOtp={setEnteredOtp} verify={verify} verifyingId={verifyingId} />
      </ScrollView>
    </SafeAreaView>
  );
}

function DeliveryGroup({ title, orders, enteredOtp, setEnteredOtp, verify, verifyingId }: {
  title: string; orders: ReturnType<typeof useDeliveryOrders>['orders']; enteredOtp: Record<string, string>;
  setEnteredOtp: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  verify: (order: ReturnType<typeof useDeliveryOrders>['orders'][number], otp: string) => void; verifyingId: string | null;
}) {
  return <View style={styles.group}><Text style={styles.groupTitle}>{title}</Text>{orders.length === 0 ? <Text style={styles.message}>No orders in this group.</Text> : orders.map((order) => (
    <View key={order.id} style={styles.card}>
      <Text style={styles.orderNumber}>{order.orderNumber} · {order.shopName}</Text>
      <Text style={styles.customer}>{order.customerName || 'Customer'} · {order.customerPhone || 'No phone'}</Text>
      <Text style={styles.address}>{order.deliveryAddress || 'Store pickup'} </Text>
      <OrderItemsList items={order.items} emptyLabel="No item details available." />
      <Text style={styles.total}>{order.paymentMethod === 'cod' ? `Collect ${formatCurrency(order.totalAmount)}` : `Total ${formatCurrency(order.totalAmount)} · paid online`}</Text>
      {order.status !== 'delivered' ? <View style={styles.verifyRow}><TextInput keyboardType="number-pad" maxLength={4} placeholder="4-digit PIN" value={enteredOtp[order.id] ?? ''} onChangeText={(value) => setEnteredOtp((current) => ({ ...current, [order.id]: value.replace(/\D/g, '') }))} style={styles.input} /><Pressable disabled={(enteredOtp[order.id] ?? '').length !== 4 || verifyingId === order.id} onPress={() => verify(order, enteredOtp[order.id])} style={styles.verifyButton}><Text style={styles.buttonText}>{verifyingId === order.id ? 'Checking…' : 'Verify & complete'}</Text></Pressable></View> : null}
    </View>
  ))}</View>;
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#fbfcfb' }, center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 }, page: { width: '100%', maxWidth: 850, alignSelf: 'center', gap: 18, padding: 20, paddingBottom: 110 }, header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }, eyebrow: { color: Palette.green, fontSize: 10, fontWeight: '800', letterSpacing: 1 }, title: { color: Palette.text, fontSize: 26, fontWeight: '900' }, back: { color: Palette.darkGreen, fontSize: 12, fontWeight: '800' }, message: { color: Palette.muted, fontSize: 12, lineHeight: 18, textAlign: 'center' }, button: { minHeight: 44, paddingHorizontal: 18, justifyContent: 'center', borderRadius: 22, backgroundColor: Palette.green }, buttonText: { color: '#ffffff', fontSize: 11, fontWeight: '800' }, group: { gap: 10 }, groupTitle: { color: Palette.darkGreen, fontSize: 16, fontWeight: '900' }, card: { gap: 8, padding: 15, borderWidth: 1, borderColor: Palette.border, borderRadius: 16, backgroundColor: Palette.surface }, orderNumber: { color: Palette.text, fontSize: 14, fontWeight: '800' }, customer: { color: Palette.darkGreen, fontSize: 12, fontWeight: '700' }, address: { color: Palette.muted, fontSize: 12 }, total: { color: Palette.text, fontSize: 13, fontWeight: '800' }, verifyRow: { flexDirection: 'row', gap: 8 }, input: { flex: 1, minHeight: 42, paddingHorizontal: 12, borderWidth: 1, borderColor: '#d5e0d6', borderRadius: 21, color: Palette.text }, verifyButton: { minHeight: 42, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 21, backgroundColor: Palette.green }, feedback: { padding: 12, borderRadius: 10, backgroundColor: '#eaf7e9' }, feedbackError: { backgroundColor: '#fff0ee' }, feedbackText: { color: Palette.darkGreen, fontSize: 11, fontWeight: '700' },
});
