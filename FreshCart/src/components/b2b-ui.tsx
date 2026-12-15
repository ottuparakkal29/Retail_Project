import type { ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View, type KeyboardTypeOptions } from 'react-native';

import { AppText as Text } from '@/components/app-text';
import { Palette } from '@/constants/palette';
import { STATUS_LABEL, type B2BOrderStatus } from '@/lib/b2b';

export function Field({
  label, value, onChangeText, placeholder, keyboardType, multiline, autoCapitalize,
}: {
  label: string; value: string; onChangeText: (v: string) => void; placeholder?: string;
  keyboardType?: KeyboardTypeOptions; multiline?: boolean; autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
}) {
  return (
    <View style={ui.field}>
      <Text style={ui.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#8b958d"
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        multiline={multiline}
        style={[ui.input, multiline && { minHeight: 64, textAlignVertical: 'top' }]}
      />
    </View>
  );
}

export function Chips<T extends string>({
  options, value, onChange,
}: { options: { key: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={ui.chips}>
      {options.map((option) => (
        <Pressable key={option.key} onPress={() => onChange(option.key)} style={[ui.chip, value === option.key && ui.chipActive]}>
          <Text style={[ui.chipText, value === option.key && ui.chipTextActive]}>{option.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Tabs<T extends string>({
  tabs, value, onChange,
}: { tabs: { key: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={ui.tabs}>
      {tabs.map((tab) => (
        <Pressable key={tab.key} onPress={() => onChange(tab.key)} style={[ui.tab, value === tab.key && ui.tabActive]}>
          <Text style={[ui.tabText, value === tab.key && ui.tabTextActive]}>{tab.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Button({
  label, onPress, kind = 'primary', disabled,
}: { label: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'danger'; disabled?: boolean }) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={[ui.button, kind === 'ghost' && ui.buttonGhost, kind === 'danger' && ui.buttonDanger, disabled && { opacity: 0.55 }]}>
      <Text style={[ui.buttonText, kind === 'ghost' && { color: Palette.darkGreen }, kind === 'danger' && { color: Palette.danger }]}>{label}</Text>
    </Pressable>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return <View style={ui.card}>{children}</View>;
}

export function Notice({ text, error }: { text: string; error?: boolean }) {
  if (!text) return null;
  return <Text style={[ui.notice, error ? ui.noticeError : ui.noticeOk]}>{text}</Text>;
}

export function StatusBadge({ status }: { status: B2BOrderStatus | string }) {
  const label = STATUS_LABEL[status as B2BOrderStatus] ?? status;
  const bad = status === 'rejected';
  const done = status === 'delivered' || status === 'approved';
  return (
    <Text style={[ui.badge, bad && { backgroundColor: Palette.dangerBackground, color: Palette.danger }, done && { backgroundColor: Palette.tintStrong, color: Palette.darkGreen }]}>
      {label}
    </Text>
  );
}

export const ui = StyleSheet.create({
  field: { marginBottom: 10, flex: 1, minWidth: 140 },
  label: { color: Palette.text, fontSize: 12, fontWeight: '700', marginBottom: 5 },
  input: { borderWidth: 1, borderColor: Palette.border, borderRadius: 10, backgroundColor: '#fff', paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: Palette.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: Palette.border, backgroundColor: '#fff' },
  chipActive: { backgroundColor: Palette.green, borderColor: Palette.green },
  chipText: { color: Palette.text, fontSize: 12, fontWeight: '700' },
  chipTextActive: { color: '#fff' },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 14 },
  tab: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, backgroundColor: Palette.tint },
  tabActive: { backgroundColor: Palette.green },
  tabText: { color: Palette.darkGreen, fontWeight: '800', fontSize: 13 },
  tabTextActive: { color: '#fff' },
  button: { backgroundColor: Palette.green, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10, alignItems: 'center', justifyContent: 'center' },
  buttonGhost: { backgroundColor: '#fff', borderWidth: 1, borderColor: Palette.border },
  buttonDanger: { backgroundColor: Palette.dangerBackground, borderWidth: 1, borderColor: Palette.dangerBorder },
  buttonText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  card: { backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: Palette.border, padding: 16, marginBottom: 12 },
  notice: { padding: 10, borderRadius: 10, marginBottom: 10, fontSize: 13, fontWeight: '600' },
  noticeOk: { backgroundColor: Palette.tintStrong, color: Palette.darkGreen },
  noticeError: { backgroundColor: Palette.dangerBackground, color: Palette.danger },
  badge: { alignSelf: 'flex-start', backgroundColor: Palette.warningBackground, color: Palette.warning, fontSize: 11, fontWeight: '800', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  title: { color: Palette.darkGreen, fontSize: 24, fontWeight: '900' },
  eyebrow: { color: Palette.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  subtitle: { color: Palette.muted, fontSize: 13, marginTop: 4 },
  cardTitle: { color: Palette.text, fontSize: 15, fontWeight: '800' },
  meta: { color: Palette.muted, fontSize: 12, marginTop: 3 },
});
