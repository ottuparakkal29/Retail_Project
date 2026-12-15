import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText as Text } from '@/components/app-text';
import { typeLabel, type SupplierType } from '@/lib/b2b';

export type SupplierTabKey = 'catalog' | 'orders' | 'profile';

export const SUPPLIER_TABS: { key: SupplierTabKey; icon: string; label: string }[] = [
  { key: 'catalog', icon: '▣', label: 'Wholesale Catalog' },
  { key: 'orders', icon: '🧾', label: 'Incoming Retailer POs' },
  { key: 'profile', icon: '🏭', label: 'Company Profile & Approval Status' },
];

export function B2BSupplierSidebar({ companyName, type, active, onSelect }: {
  companyName: string; type: SupplierType; active: SupplierTabKey; onSelect: (key: SupplierTabKey) => void;
}) {
  return (
    <View style={styles.sidebar}>
      <View>
        <View style={styles.brand}>
          <Text numberOfLines={2} style={styles.company}>{companyName}</Text>
          <View style={styles.badge}><Text style={styles.badgeText}>{typeLabel(type).toUpperCase()}</Text></View>
        </View>
        <View style={{ paddingTop: 17 }}>
          {SUPPLIER_TABS.map((item) => (
            <Pressable key={item.key} accessibilityRole="button" accessibilityState={{ selected: item.key === active }}
              onPress={() => onSelect(item.key)} style={[styles.item, item.key === active && styles.itemActive]}>
              <Text style={styles.icon}>{item.icon}</Text>
              <Text numberOfLines={2} style={[styles.itemText, item.key === active && styles.itemTextActive, { flexShrink: 1 }]}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <Pressable onPress={() => router.replace('/profile')} style={styles.back}>
        <Text style={styles.backText}>↪ Back to account</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  sidebar: { width: 240, paddingHorizontal: 15, paddingVertical: 18, backgroundColor: '#fff', borderRightWidth: 1, borderRightColor: '#e7ede7', justifyContent: 'space-between' },
  brand: { paddingHorizontal: 9, paddingBottom: 20, borderBottomWidth: 1, borderBottomColor: '#edf0ed', gap: 8 },
  company: { color: '#176a35', fontSize: 17, fontWeight: '900' },
  badge: { alignSelf: 'flex-start', backgroundColor: '#dcf1d6', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: '#1b7539', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  item: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 11, marginBottom: 4, borderRadius: 10 },
  itemActive: { backgroundColor: '#e9f8e5' },
  icon: { width: 20, color: '#526456', fontSize: 18, textAlign: 'center' },
  itemText: { color: '#425146', fontSize: 12, fontWeight: '600' },
  itemTextActive: { color: '#216a35', fontWeight: '800' },
  back: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 10 },
  backText: { color: '#536156', fontSize: 11, fontWeight: '600' },
});
