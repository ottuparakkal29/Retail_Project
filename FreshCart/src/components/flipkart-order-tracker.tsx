import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { AppText as Text } from '@/components/app-text';
import { Palette } from '@/constants/palette';
import { useLanguage } from '@/context/LanguageContext';
import { type FulfillmentType, type OrderStatus } from '@/lib/orders';

type Props = {
  status: OrderStatus;
  fulfillmentType: FulfillmentType;
  deliveryOtp?: string | null;
};

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const BADGE = 36;

function getSteps(fulfillmentType: FulfillmentType, t: ReturnType<typeof useLanguage>['t']): { label: string; icon: IconName; status: string }[] {
  const isPickup = fulfillmentType === 'pickup';
  return [
    { label: t('ordered'), icon: 'receipt-outline', status: 'pending' },
    { label: t('confirmed'), icon: 'checkmark-circle-outline', status: 'accepted' },
    { label: t('packed'), icon: 'cube-outline', status: 'preparing' },
    isPickup
      ? { label: t('readyForPickup'), icon: 'storefront-outline', status: 'ready_for_pickup' }
      : { label: t('outForDelivery'), icon: 'bicycle-outline', status: 'out_for_delivery' },
    { label: t('delivered'), icon: 'home-outline', status: 'delivered' },
  ];
}

export function FlipkartOrderTracker({ status, fulfillmentType, deliveryOtp }: Props) {
  const { t } = useLanguage();
  const steps = getSteps(fulfillmentType, t);
  const rejected = status === 'rejected' || status === 'cancelled';
  const found = steps.findIndex((step) => step.status === status);
  const currentIndex = rejected ? -1 : Math.max(0, found);
  const lastIndex = steps.length - 1;
  const [progress] = useState(() => new Animated.Value(0));
  const pulse = useRef(new Animated.Value(0)).current;
  const active = status !== 'delivered' && !rejected;

  useEffect(() => {
    Animated.timing(progress, {
      toValue: rejected ? 0 : currentIndex / lastIndex,
      duration: 700,
      useNativeDriver: false,
    }).start();
  }, [currentIndex, lastIndex, progress, rejected]);

  useEffect(() => {
    if (!active) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 900, useNativeDriver: false }),
        Animated.timing(pulse, { toValue: 0, duration: 900, useNativeDriver: false }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, pulse]);

  if (rejected) {
    return (
      <View style={styles.alert}>
        <Ionicons color={Palette.danger} name="close-circle" size={22} />
        <View style={styles.alertCopy}>
          <Text style={styles.alertTitle}>{status === 'cancelled' ? t('orderCancelled') : t('orderRejected')}</Text>
          <Text style={styles.alertText}>
            {status === 'cancelled' ? 'This order was cancelled.' : 'This order was rejected by the shop.'}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <View style={styles.track} />
        <Animated.View
          style={[
            styles.progressTrack,
            { width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '80%'] }) },
          ]}
        />
        {steps.map((step, index) => {
          const complete = index <= currentIndex;
          const current = index === currentIndex && active;
          return (
            <View key={step.status} style={styles.step}>
              <View style={styles.badgeWrap}>
                {current ? (
                  <Animated.View
                    style={[
                      styles.glow,
                      {
                        opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0.1] }),
                        transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.5] }) }],
                      },
                    ]}
                  />
                ) : null}
                <View style={[styles.badge, complete && styles.badgeComplete]}>
                  <Ionicons color={complete ? '#ffffff' : '#9aa89b'} name={step.icon} size={18} />
                </View>
              </View>
              <Text numberOfLines={2} style={[styles.label, complete && styles.labelComplete]}>{step.label}</Text>
            </View>
          );
        })}
      </View>

      {active && deliveryOtp ? (
        <View style={styles.otpCard}>
          <Text style={styles.otpTitle}>{t('deliveryVerificationCode')}</Text>
          <View accessible accessibilityLabel={`Delivery code ${deliveryOtp.split('').join(' ')}`} style={styles.digits}>
            {deliveryOtp.split('').map((digit, index) => (
              <View key={`${index}-${digit}`} style={styles.digitBox}>
                <Text selectable style={styles.digit}>{digit}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.otpNote}>
            Tell this 4-digit code to the deliveryman when receiving your order. Your status will automatically change to Delivered once entered.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12, paddingVertical: 6 },
  row: { position: 'relative', flexDirection: 'row', justifyContent: 'space-between' },
  track: { position: 'absolute', top: BADGE / 2 - 2, left: '10%', width: '80%', height: 4, borderRadius: 2, backgroundColor: '#e1e6e1' },
  progressTrack: { position: 'absolute', top: BADGE / 2 - 2, left: '10%', height: 4, borderRadius: 2, backgroundColor: Palette.green },
  step: { zIndex: 1, width: '20%', alignItems: 'center', gap: 6 },
  badgeWrap: { width: BADGE, height: BADGE, alignItems: 'center', justifyContent: 'center' },
  glow: { position: 'absolute', width: BADGE, height: BADGE, borderRadius: BADGE / 2, backgroundColor: Palette.green },
  badge: {
    width: BADGE,
    height: BADGE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BADGE / 2,
    backgroundColor: '#e8ece8',
  },
  badgeComplete: { backgroundColor: Palette.green },
  label: { color: Palette.muted, fontSize: 9, fontWeight: '600', textAlign: 'center' },
  labelComplete: { color: Palette.darkGreen, fontWeight: '800' },
  alert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: Palette.dangerBorder,
    borderRadius: 12,
    backgroundColor: Palette.dangerBackground,
  },
  alertCopy: { flex: 1, gap: 2 },
  alertTitle: { color: Palette.danger, fontSize: 13, fontWeight: '800' },
  alertText: { color: Palette.danger, fontSize: 11 },
  otpCard: {
    gap: 10,
    padding: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#c5e1c4',
    borderRadius: 14,
    backgroundColor: '#f0faee',
  },
  otpTitle: { color: Palette.darkGreen, fontSize: 13, fontWeight: '800' },
  digits: { flexDirection: 'row', gap: 10 },
  digitBox: {
    width: 46,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Palette.green,
    borderRadius: 10,
    backgroundColor: Palette.surface,
  },
  digit: { color: Palette.darkGreen, fontSize: 26, fontWeight: '900' },
  otpNote: { color: '#4f6354', fontSize: 10, lineHeight: 15, textAlign: 'center' },
});
