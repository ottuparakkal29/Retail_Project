import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { AppText as Text } from '@/components/app-text';
import { LocalizedText } from '@/components/localized-text';
import { relativeTime, UPDATE_STYLES, type UpdateType } from '@/lib/shop-updates';

export type UpdateCardData = {
  title: string;
  description: string | null;
  update_type: UpdateType;
  festival_tag: string | null;
  image_url: string | null;
  created_at: string;
};

export function UpdateCard({ update, shopName, location, now, followSlot, onShop }: {
  update: UpdateCardData;
  shopName: string;
  location: string;
  now: number;
  followSlot?: ReactNode;
  onShop?: () => void;
}) {
  const style = UPDATE_STYLES[update.update_type];
  const gradientId = `deal-${update.update_type}`;
  return (
    <View style={styles.card}>
      <View style={styles.banner}>
        {update.image_url ? (
          <Image source={{ uri: update.image_url }} contentFit="cover" style={StyleSheet.absoluteFill} accessibilityLabel={update.title} />
        ) : (
          <>
            <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} preserveAspectRatio="none">
              <Defs>
                <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor={style.colors[0]} />
                  <Stop offset="1" stopColor={style.colors[1]} />
                </LinearGradient>
              </Defs>
              <Rect width="100%" height="100%" fill={`url(#${gradientId})`} />
            </Svg>
            <Text style={styles.icon}>{style.icon}</Text>
          </>
        )}
        <View style={styles.badges}>
          <View style={[styles.pill, { backgroundColor: style.badge }]}>
            <Text style={styles.pillText}>{style.text}</Text>
          </View>
          {update.festival_tag ? (
            <View style={[styles.pill, styles.tagPill]}>
              <Text style={[styles.pillText, styles.tagText]}>{update.festival_tag}</Text>
            </View>
          ) : null}
        </View>
        <View style={styles.time}><Text style={styles.timeText}>{relativeTime(update.created_at, now)}</Text></View>
      </View>
      <View style={styles.body}>
        <View style={styles.header}>
          <View style={styles.shopInfo}>
            <LocalizedText numberOfLines={1} style={styles.shop} text={shopName} suffix=" ✓" />
                        <LocalizedText numberOfLines={1} style={styles.location} text={location} />
          </View>
          {followSlot}
        </View>
        <LocalizedText numberOfLines={2} style={styles.title} text={update.title} />
                <LocalizedText numberOfLines={2} style={styles.description} text={update.description || ' '} />
        <Pressable accessibilityRole="link" accessibilityLabel={`Shop now at ${shopName}`} disabled={!onShop} onPress={onShop} style={styles.cta}>
          <Text style={styles.ctaText}>Shop Now →</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#e3ebe1', overflow: 'hidden', width: '100%' },
  banner: { height: 180, backgroundColor: '#eaf5eb', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  icon: { fontSize: 64 },
  badges: { position: 'absolute', top: 10, left: 10, right: 90, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 14 },
  pillText: { color: '#ffffff', fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
  tagPill: { backgroundColor: '#ffffff' },
  tagText: { color: '#07552c' },
  time: { position: 'absolute', top: 10, right: 10, backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 12 },
  timeText: { color: '#ffffff', fontSize: 10, fontWeight: '600' },
  body: { padding: 14, gap: 8 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  shopInfo: { flex: 1, minWidth: 0 },
  shop: { color: '#17331e', fontSize: 13, fontWeight: '700' },
  verified: { color: '#138a39' },
  location: { color: '#68756b', fontSize: 11 },
  title: { color: '#17331e', fontSize: 16, fontWeight: '800', lineHeight: 22 },
  description: { color: '#425146', fontSize: 13, lineHeight: 18 },
  cta: { backgroundColor: '#138a39', borderRadius: 12, paddingVertical: 11, alignItems: 'center', marginTop: 4 },
  ctaText: { color: '#ffffff', fontWeight: '800', fontSize: 14 },
});
