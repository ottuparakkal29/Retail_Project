import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText as Text } from '@/components/app-text';
import { BusinessMobileMenu, BusinessSidebar } from '@/components/business-sidebar';
import { useResponsiveBreakpoint } from '@/hooks/use-responsive-breakpoint';
import { Palette } from '@/constants/palette';
import { fetchBusinessContext, fetchDeliveryStaff, type BusinessContext, type DeliveryStaff } from '@/lib/orders';
import { supabase } from '@/lib/supabase';

export default function DeliveryTeamScreen() {
  const isWide = useResponsiveBreakpoint(850);
  const [business, setBusiness] = useState<{ id: string; name: string } | null>(null);
  const [staff, setStaff] = useState<DeliveryStaff[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [success, setSuccess] = useState('');
  const [newCode, setNewCode] = useState<{ code: string; name: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');

  async function load() {
    setLoading(true);
    try {
      const context: BusinessContext = await fetchBusinessContext();
      if (context.kind !== 'ready') {
        setFeedback('An approved business account is required to manage delivery staff.');
        return;
      }
      setBusiness({ id: context.businessId, name: context.businessName });
      setStaff(await fetchDeliveryStaff(context.businessId));
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Unable to load the delivery team.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, []);

  async function addStaff() {
    const phoneDigits = phone.replace(/\D/g, '');
    const cleanEmail = email.trim().toLowerCase();
    if (!business || !name.trim() || phoneDigits.length !== 10 || (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail))) {
      setSuccess('');
      setFeedback('Enter the full name and a 10-digit phone number.');
      return;
    }
    setSaving(true);
    setFeedback('');
    setSuccess('');
    setNewCode(null);
    try {
      const { data, error } = await supabase.from('delivery_staff').insert({
        business_id: business.id,
        full_name: name.trim(),
        phone: phoneDigits,
        email: cleanEmail || null,
        is_active: true,
      }).select('pairing_code').single();
      if (error) throw error;
      setNewCode({ code: (data as { pairing_code: string | null } | null)?.pairing_code ?? '', name: name.trim() });
      setName('');
      setPhone('');
      setEmail('');
      await load();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Unable to add this delivery person.');
    } finally {
      setSaving(false);
    }
  }

  async function copyCode(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setSuccess('Code copied!');
    } catch {
      setSuccess(`Code: ${value}`);
    }
  }

  async function regenerateCode(person: DeliveryStaff) {
    try {
      const { error } = await supabase.rpc('regenerate_delivery_pairing_code', { p_staff_id: person.id });
      if (error) throw error;
      await load();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Unable to generate a new code.');
    }
  }

  async function toggleStaff(person: DeliveryStaff) {
    try {
      const { error } = await supabase.from('delivery_staff').update({ is_active: !person.isActive }).eq('id', person.id);
      if (error) throw error;
      await load();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Unable to update this delivery person.');
    }
  }

  async function removeStaff(person: DeliveryStaff) {
    try {
      const { error } = await supabase.from('delivery_staff').delete().eq('id', person.id);
      if (error) throw error;
      await load();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Unable to remove this delivery person.');
    }
  }

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.safeArea}>
      <View style={styles.frame}>
      {isWide ? <BusinessSidebar active="delivery-team" /> : null}
      <ScrollView style={styles.main} contentContainerStyle={styles.page}>
        <Pressable onPress={() => router.replace('/incoming-orders')}><Text style={styles.back}>← Incoming orders</Text></Pressable>
        <Text style={styles.eyebrow}>BUSINESS STUDIO</Text>
        <Text style={styles.title}>Delivery Team</Text>
        <Text style={styles.subtitle}>{business ? `Manage delivery partners for ${business.name}.` : 'Manage the people who deliver your orders.'}</Text>
        {!isWide ? <View style={{ alignItems: 'flex-start' }}><BusinessMobileMenu active="delivery-team" /></View> : null}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>+ Add Deliveryman</Text>
          <Text style={styles.label}>Full Name *</Text>
          <TextInput value={name} onChangeText={setName} placeholder="Full name" placeholderTextColor="#8b958d" style={styles.input} />
          <Text style={styles.label}>Phone Number * (10 digits)</Text>
          <TextInput value={phone} onChangeText={(value) => setPhone(value.replace(/\D/g, '').slice(0, 10))} placeholder="10-digit phone number" placeholderTextColor="#8b958d" keyboardType="phone-pad" maxLength={10} style={styles.input} />
          <Text style={styles.label}>Email (optional)</Text>
          <TextInput value={email} onChangeText={setEmail} placeholder="deliveryman@example.com" placeholderTextColor="#8b958d" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" style={styles.input} />
          <Pressable disabled={saving} onPress={() => void addStaff()} style={[styles.button, saving && styles.disabled]}>
            {saving ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.buttonText}>Add Deliveryman</Text>}
          </Pressable>
        </View>
        {newCode ? (
          <View style={styles.codeCard}>
            <Text style={styles.codeTitle}>✓ {newCode.name} added!</Text>
            <Text style={styles.codeDigits}>{formatCode(newCode.code)}</Text>
            <Pressable onPress={() => void copyCode(newCode.code)} style={styles.copyButton}><Text style={styles.buttonText}>Copy Code</Text></Pressable>
            <Text style={styles.codeHint}>Share this 6-digit code with your deliveryman. They can tap &apos;Delivery Partner&apos; and enter this code to join your shop immediately without creating an account.</Text>
          </View>
        ) : null}
        {success ? <Text style={styles.success}>{success}</Text> : null}
        {feedback ? <Text style={styles.feedback}>{feedback}</Text> : null}
        {loading ? <ActivityIndicator color={Palette.green} /> : staff.map((person) => (
          <View key={person.id} style={styles.person}>
            <View style={styles.personCopy}>
              <Text style={styles.personName}>{person.fullName}</Text>
              <Text style={styles.personPhone}>{person.phone}{person.email ? ` · ${person.email}` : ''}</Text>
              <View style={styles.badges}>
                <Text style={[styles.badge, person.userId ? styles.badgeLinked : styles.badgePending]}>{person.userId ? 'Connected / Paired' : 'Waiting for Pairing'}</Text>
                <Text style={[styles.badge, person.isActive ? styles.badgeLinked : styles.badgeInactive]}>{person.isActive ? 'Active' : 'Inactive'}</Text>
              </View>
              <View style={styles.badges}>
                <Text style={styles.personCode}>Code: {formatCode(person.pairingCode) || '—'}</Text>
                <Pressable onPress={() => void regenerateCode(person)}><Text style={styles.action}>New Code</Text></Pressable>
              </View>
            </View>
            <Pressable onPress={() => void toggleStaff(person)}><Text style={styles.action}>{person.isActive ? 'Set Inactive' : 'Set Active'}</Text></Pressable>
            <Pressable onPress={() => void removeStaff(person)}><Text style={styles.remove}>Delete</Text></Pressable>
          </View>
        ))}
      </ScrollView>
      </View>
    </SafeAreaView>
  );
}

function formatCode(code: string) {
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}

const styles = StyleSheet.create({
  codeCard: { gap: 8, padding: 18, alignItems: 'center', borderRadius: 16, backgroundColor: '#eaf7e9', borderWidth: 2, borderColor: Palette.green },
  codeTitle: { color: Palette.darkGreen, fontSize: 14, fontWeight: '800' },
  codeDigits: { color: Palette.darkGreen, fontSize: 44, fontWeight: '900', letterSpacing: 6 },
  codeHint: { color: Palette.darkGreen, fontSize: 12, lineHeight: 17, textAlign: 'center' },
  copyButton: { minHeight: 40, paddingHorizontal: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: Palette.green },
  personCode: { color: Palette.text, fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  safeArea: { flex: 1, backgroundColor: '#f5f8f3' },
  frame: { flex: 1, flexDirection: 'row' },
  main: { flex: 1 },
  page: { width: '100%', maxWidth: 760, alignSelf: 'center', gap: 14, padding: 20, paddingBottom: 110 },
  back: { color: Palette.darkGreen, fontSize: 12, fontWeight: '700' },
  eyebrow: { color: Palette.green, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  title: { color: Palette.text, fontSize: 28, fontWeight: '900' },
  subtitle: { color: Palette.muted, fontSize: 13 },
  card: { gap: 10, padding: 16, borderWidth: 1, borderColor: Palette.border, borderRadius: 16, backgroundColor: Palette.surface },
  cardTitle: { color: Palette.text, fontSize: 15, fontWeight: '800' },
  input: { minHeight: 44, paddingHorizontal: 13, borderWidth: 1, borderColor: '#d5e0d6', borderRadius: 10, color: Palette.text, fontSize: 13 },
  hint: { color: Palette.muted, fontSize: 10, lineHeight: 15 },
  button: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: Palette.green },
  buttonText: { color: '#ffffff', fontSize: 12, fontWeight: '800' },
  disabled: { opacity: 0.6 },
  feedback: { color: Palette.danger, fontSize: 12, fontWeight: '700' },
  success: { padding: 12, borderRadius: 10, backgroundColor: '#eaf7e9', color: Palette.darkGreen, fontSize: 12, fontWeight: '700' },
  label: { color: Palette.text, fontSize: 11, fontWeight: '800' },
  badges: { flexDirection: 'row', gap: 6, marginTop: 4 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, overflow: 'hidden', fontSize: 9, fontWeight: '800' },
  badgeLinked: { backgroundColor: '#eaf7e9', color: Palette.darkGreen },
  badgePending: { backgroundColor: '#fff4e0', color: '#b26a00' },
  badgeInactive: { backgroundColor: '#f0f0f0', color: Palette.muted },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderWidth: 1, borderColor: Palette.border, borderRadius: 14, backgroundColor: Palette.surface },
  personCopy: { flex: 1, gap: 2 },
  personName: { color: Palette.text, fontSize: 13, fontWeight: '800' },
  personPhone: { color: Palette.muted, fontSize: 11 },
  action: { color: Palette.darkGreen, fontSize: 10, fontWeight: '800' },
  remove: { color: Palette.danger, fontSize: 10, fontWeight: '800' },
});
