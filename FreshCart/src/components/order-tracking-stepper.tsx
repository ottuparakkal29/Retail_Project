import { useEffect, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { AppText as Text } from '@/components/app-text';
import { Palette } from '@/constants/palette';
import { type FulfillmentType, type OrderStatus } from '@/lib/orders';

type Props = {
  status: OrderStatus;
  fulfillmentType: FulfillmentType;
};

const DELIVERY_STEPS = ['Ordered', 'Accepted', 'Preparing', 'Out for Delivery', 'Delivered'];

export function OrderTrackingStepper({ status, fulfillmentType }: Props) {
  const steps = fulfillmentType === 'pickup'
    ? ['Ordered', 'Accepted', 'Preparing', 'Ready for Pickup', 'Delivered']
    : DELIVERY_STEPS;
  const rejected = status === 'rejected' || status === 'cancelled';
  const currentIndex = rejected
    ? -1
    : status === 'ready_for_pickup'
      ? 3
      : Math.max(0, steps.findIndex((step) => step.toLowerCase().replaceAll(' ', '_') === status));
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(progress, {
      toValue: rejected ? 0 : currentIndex / (steps.length - 1),
      duration: 450,
      useNativeDriver: false,
    }).start();
  }, [currentIndex, progress, rejected, steps.length]);

  return (
    <View style={styles.container}>
      <View style={styles.trackRow}>
        <View style={styles.track} />
        <Animated.View
          style={[
            styles.progressTrack,
            {
              width: progress.interpolate({
                inputRange: [0, 1],
                outputRange: ['0%', '100%'],
              }),
            },
          ]}
        />
        {steps.map((label, index) => {
          const complete = !rejected && index <= currentIndex;
          const active = !rejected && index === currentIndex;
          return (
            <View key={label} style={styles.step}>
              <View style={[styles.node, complete && styles.nodeComplete, active && styles.nodeActive, rejected && index === 0 && styles.nodeMuted]}>
                <Text style={[styles.nodeText, complete && styles.nodeTextComplete]}>{complete ? '✓' : index + 1}</Text>
              </View>
              <Text style={[styles.label, active && styles.labelActive]}>{label}</Text>
            </View>
          );
        })}
      </View>
      {rejected ? (
        <Text style={styles.exception}>{status === 'cancelled' ? 'This order was cancelled.' : 'This order was rejected by the shop.'}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8, paddingVertical: 6 },
  trackRow: { position: 'relative', flexDirection: 'row', justifyContent: 'space-between' },
  track: { position: 'absolute', top: 13, left: 16, right: 16, height: 3, borderRadius: 2, backgroundColor: '#dce8dd' },
  progressTrack: { position: 'absolute', top: 13, left: 16, height: 3, borderRadius: 2, backgroundColor: Palette.green },
  step: { zIndex: 1, width: '20%', alignItems: 'center', gap: 5 },
  node: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 15, borderWidth: 2, borderColor: '#cbd9cc', backgroundColor: Palette.surface },
  nodeComplete: { borderColor: Palette.green, backgroundColor: '#eaf7e9' },
  nodeActive: { shadowColor: Palette.green, shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 0 }, elevation: 3 },
  nodeMuted: { borderColor: '#aeb8af' },
  nodeText: { color: Palette.muted, fontSize: 10, fontWeight: '800' },
  nodeTextComplete: { color: Palette.darkGreen },
  label: { color: Palette.muted, fontSize: 8, fontWeight: '600', textAlign: 'center' },
  labelActive: { color: Palette.darkGreen, fontWeight: '800' },
  exception: { color: Palette.danger, fontSize: 11, fontWeight: '700', textAlign: 'center' },
});
