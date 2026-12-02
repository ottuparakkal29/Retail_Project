import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText as Text } from '@/components/app-text';
import { BusinessNavTabs } from '@/components/business-nav-tabs';
import { Palette } from '@/constants/palette';
import { fetchBusinessContext, fetchDeliveryStaff, type BusinessContext, type DeliveryStaff } from '@/lib/orders';
import { supabase } from '@/lib/supabase';

export default function DeliveryTeamScreen() {
  const [business, setBusiness] = useState<{ id: string; name: string } | null>(null);
  const [staff, setStaff] = useState<DeliveryStaff[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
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
    if (!business || !name.trim() || phone.trim().replace(/\D/g, '').length < 7) {
      setFeedback('Enter the delivery person’s full name and a valid phone number.');
      return;
    }
    setSaving(true);
    setFeedback('');
    try {
      const { error } = await supabase.from('delivery_staff').insert({
        business_id: business.id,
        full_name: name.trim(),
        phone: phone.trim(),
        is_active: true,
      });
      if (error) throw error;
      setName('');
      setPhone('');
      await load();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Unable to add this delivery person.');
    } finally {
      setSaving(false);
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
      <ScrollView contentContainerStyle={styles.page}>
        <Pressable onPress={() => router.replace('/incoming-orders')}><Text style={styles.back}>← Incoming orders</Text></Pressable>
        <Text style={styles.eyebrow}>BUSINESS STUDIO</Text>
        <Text style={styles.title}>Delivery Team</Text>
        <Text style={styles.subtitle}>{business ? `Manage delivery partners for ${business.name}.` : 'Manage the people who deliver your orders.'}</Text>
        <BusinessNavTabs active="delivery-team" />
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Add a delivery person</Text>
          <TextInput value={name} onChangeText={setName} placeholder="Full name" style={styles.input} />
          <TextInput value={phone} onChangeText={setPhone} placeholder="Phone number" keyboardType="phone-pad" style={styles.input} />
          <Text style={styles.hint}>When they sign in with this phone number, the account can be linked to this team member.</Text>
          <Pressable disabled={saving} onPress={() => void addStaff()} style={[styles.button, saving && styles.disabled]}>
            {saving ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.buttonText}>Add delivery person</Text>}
          </Pressable>
        </View>
        {feedback ? <Text style={styles.feedback}>{feedback}</Text> : null}
        {loading ? <ActivityIndicator color={Palette.green} /> : staff.map((person) => (
          <View key={person.id} style={styles.person}>
            <View style={styles.personCopy}>
              <Text style={styles.personName}>{person.fullName}</Text>
              <Text style={styles.personPhone}>{person.phone}{person.userId ? ' · linked' : ''}</Text>
            </View>
            <Pressable onPress={() => void toggleStaff(person)}><Text style={styles.action}>{person.isActive ? 'Deactivate' : 'Activate'}</Text></Pressable>
            <Pressable onPress={() => void removeStaff(person)}><Text style={styles.remove}>Remove</Text></Pressable>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#fbfcfb' },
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
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderWidth: 1, borderColor: Palette.border, borderRadius: 14, backgroundColor: Palette.surface },
  personCopy: { flex: 1, gap: 2 },
  personName: { color: Palette.text, fontSize: 13, fontWeight: '800' },
  personPhone: { color: Palette.muted, fontSize: 11 },
  action: { color: Palette.darkGreen, fontSize: 10, fontWeight: '800' },
  remove: { color: Palette.danger, fontSize: 10, fontWeight: '800' },
});
