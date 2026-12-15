import { useEffect, useRef, useState } from 'react';
import { router, type Href } from 'expo-router';
import { Animated, Modal, Pressable, StyleSheet, View } from 'react-native';

import { AppText as Text } from '@/components/app-text';
import { useLanguage, type TranslationKey } from '@/context/LanguageContext';
import { fetchBusinessContext } from '@/lib/orders';

const SIDEBAR_WIDTH = 240;

export type BusinessSidebarKey = 'dashboard' | 'updates' | 'products' | 'delivery-team' | 'orders' | 'b2b';

const ITEMS: { key: BusinessSidebarKey; icon: string; label: TranslationKey | 'buyWholesale'; href: Href }[] = [
  { key: 'dashboard', icon: '⌂', label: 'dashboard', href: '/products' },
  { key: 'updates', icon: '✦', label: 'todaysUpdate', href: '/shop-updates' },
  { key: 'products', icon: '▣', label: 'products', href: '/products' },
  { key: 'delivery-team', icon: '🚚', label: 'deliveryTeam', href: '/delivery-team' },
  { key: 'orders', icon: '🧾', label: 'incomingOrders', href: '/incoming-orders' },
    { key: 'b2b', icon: '🏭', label: 'buyWholesale', href: '/b2b-buy' },
];

export function BusinessSidebar({ active, onNavigate }: { active: BusinessSidebarKey; onNavigate?: () => void }) {
  const { t } = useLanguage();
  const [shopName, setShopName] = useState('');
  useEffect(() => {
    void fetchBusinessContext()
      .then((context) => setShopName(context.kind === 'ready' ? context.businessName : ''))
      .catch(() => setShopName(''));
  }, []);
  return (
    <View style={styles.sidebar}>
      <View>
        <View style={styles.brand}>
          <View style={styles.leafMark}><Text style={styles.leafMarkText}>F</Text></View>
          <View style={{ flexShrink: 1 }}>
            <Text numberOfLines={2} style={styles.brandName}>{shopName || 'FreshCart'}</Text>
            <Text style={styles.brandCaption}>{t('businessPanel').toUpperCase()}</Text>
          </View>
        </View>
        <View style={styles.menu}>
          {ITEMS.map((item) => (
            <SidebarItem
              key={item.key}
              active={item.key === active}
              icon={item.icon}
              label={item.label === 'buyWholesale' ? 'Buy Wholesale (B2B)' : t(item.label)}
              onPress={() => {
                onNavigate?.();
                if (item.key !== active) router.replace(item.href);
              }}
            />
          ))}
        </View>
      </View>
      <Pressable onPress={() => { onNavigate?.(); router.replace('/'); }} style={styles.logoutButton}>
        <Text style={styles.logoutIcon}>↪</Text>
        <Text numberOfLines={2} style={styles.logoutLabel}>{t('backToStorefront')}</Text>
      </Pressable>
    </View>
  );
}

// Phone layout: a hamburger button that slides the same sidebar in from the left.
export function BusinessMobileMenu({ active }: { active: BusinessSidebarKey }) {
  const [visible, setVisible] = useState(false);
  const slide = useRef(new Animated.Value(-SIDEBAR_WIDTH)).current;
  const fade = useRef(new Animated.Value(0)).current;

  function open() {
    setVisible(true);
    Animated.parallel([
      Animated.timing(slide, { toValue: 0, duration: 220, useNativeDriver: true }),
      Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }),
    ]).start();
  }

  function close() {
    Animated.parallel([
      Animated.timing(slide, { toValue: -SIDEBAR_WIDTH, duration: 180, useNativeDriver: true }),
      Animated.timing(fade, { toValue: 0, duration: 180, useNativeDriver: true }),
    ]).start(() => setVisible(false));
  }

  return (
    <>
      <Pressable accessibilityLabel="Open menu" accessibilityRole="button" onPress={open} style={styles.hamburger}>
        <View style={styles.bar} />
        <View style={styles.bar} />
        <View style={styles.bar} />
      </Pressable>
      <Modal animationType="none" onRequestClose={close} transparent visible={visible}>
        <View style={styles.overlay}>
          <Animated.View style={[styles.backdrop, { opacity: fade }]}>
            <Pressable accessibilityLabel="Close menu" onPress={close} style={StyleSheet.absoluteFill} />
          </Animated.View>
          <Animated.View style={[styles.drawer, { transform: [{ translateX: slide }] }]}>
            <BusinessSidebar active={active} onNavigate={close} />
          </Animated.View>
        </View>
      </Modal>
    </>
  );
}

function SidebarItem({ active, icon, label, onPress }: { active: boolean; icon: string; label: string; onPress: () => void }) {
  const [hover, setHover] = useState(false);
  const lit = active || hover;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      style={[styles.item, lit && styles.itemActive]}>
      <Text style={[styles.itemIcon, lit && styles.itemIconActive]}>{icon}</Text>
      <Text numberOfLines={2} style={[styles.itemText, lit && styles.itemTextActive, { flexShrink: 1 }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hamburger: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 12, borderWidth: 1, borderColor: '#e3ebe1', backgroundColor: '#fff' },
  bar: { width: 20, height: 2.5, borderRadius: 2, backgroundColor: '#216a35' },
  overlay: { flex: 1 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(15, 30, 18, 0.45)' },
  drawer: { position: 'absolute', top: 0, bottom: 0, left: 0, width: SIDEBAR_WIDTH },
  sidebar: { width: SIDEBAR_WIDTH, paddingHorizontal: 15, paddingVertical: 18, backgroundColor: '#fff', borderRightWidth: 1, borderRightColor: '#e7ede7', justifyContent: 'space-between' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 9, paddingBottom: 25, borderBottomWidth: 1, borderBottomColor: '#edf0ed' },
  leafMark: { width: 38, height: 38, borderRadius: 13, backgroundColor: '#dcf1d6', alignItems: 'center', justifyContent: 'center' },
  leafMarkText: { color: '#1b7539', fontSize: 22, fontWeight: '900' },
  brandName: { color: '#176a35', fontSize: 17, fontWeight: '900', letterSpacing: -0.5 },
  brandCaption: { color: '#7d8b7e', fontSize: 8, fontWeight: '700', letterSpacing: 1.1, marginTop: 2 },
  menu: { paddingTop: 17 },
  item: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 11, marginBottom: 4, borderRadius: 10 },
  itemActive: { backgroundColor: '#e9f8e5' },
  itemIcon: { width: 20, color: '#526456', fontSize: 18, fontWeight: '700', textAlign: 'center' },
  itemIconActive: { color: '#21823d' },
  itemText: { color: '#425146', fontSize: 11, fontWeight: '600' },
  itemTextActive: { color: '#216a35', fontWeight: '800' },
  logoutButton: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10 },
  logoutIcon: { color: '#546357', fontSize: 17 },
  logoutLabel: { color: '#536156', fontSize: 10, fontWeight: '600' },
});
