import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText as Text } from '@/components/app-text';
import { LanguageToggle } from '@/components/language-toggle';
import { useLanguage } from '@/context/LanguageContext';
import { useCart } from '@/contexts/cart-context';
import { useResponsiveBreakpoint } from '@/hooks/use-responsive-breakpoint';
import { supabase } from '@/lib/supabase';

const GREEN = '#138a39';
const DARK_GREEN = '#07552c';

type Account = {
  address: string;
  email: string;
  fullName: string;
  phone: string;
  role: string;
};

export default function ProfileScreen() {
  const isWide = useResponsiveBreakpoint(760);
  const { itemCount, subtotal } = useCart();
  const { t } = useLanguage();
  const [account, setAccount] = useState<Account | null>(null);
  const [accountError, setAccountError] = useState('');
  const [signOutError, setSignOutError] = useState('');
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadAccount(userId: string | null, email: string) {
      if (!userId) {
        if (active) setAccount(null);
        return;
      }

      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('full_name, phone, role, address')
          .eq('auth_user_id', userId)
          .maybeSingle();
        if (error) throw error;
        if (active) {
          setAccount({
            address: data?.address ?? '',
            email,
            fullName: data?.full_name ?? '',
            phone: data?.phone ?? '',
            role: data?.role ?? 'customer',
          });
          setAccountError('');
        }
      } catch (error) {
        if (active) {
          setAccountError(
            error instanceof Error ? error.message : 'Unable to load account details.',
          );
        }
      }
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setTimeout(
        () => void loadAccount(session?.user.id ?? null, session?.user.email ?? ''),
        0,
      );
    });

    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) throw error;
      void loadAccount(data.session?.user.id ?? null, data.session?.user.email ?? '');
    }).catch((error: unknown) => {
      if (active) {
        setAccountError(
          error instanceof Error ? error.message : 'Unable to verify your account.',
        );
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError('');
    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) throw error;
      router.replace('/');
    } catch (error) {
      setSignOutError(error instanceof Error ? error.message : 'Unable to sign out.');
    } finally {
      setSigningOut(false);
    }
  }

  const displayName = account?.fullName || account?.email.split('@')[0] || 'shopper';
  const roleLabel = account?.role
    ? account.role.charAt(0).toUpperCase() + account.role.slice(1)
    : 'Guest shopper';

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.pageScroll}
        showsVerticalScrollIndicator={false}>
        <View style={[styles.content, isWide && styles.contentWide]}>
          <View style={styles.brandRow}>
            <View style={styles.demoBadge}>
              <Text style={styles.demoBadgeText}>{account ? roleLabel.toUpperCase() : 'GUEST'}</Text>
            </View>
          </View>

          <View style={styles.heading}>
            <Text style={styles.eyebrow}>A LITTLE ABOUT YOU</Text>
            <Text style={styles.title}>My profile</Text>
            <Text style={styles.subtitle}>Your FreshCart account, all in one place.</Text>
          </View>

          <View style={[styles.mainGrid, isWide && styles.mainGridWide]}>
            <View style={[styles.primaryColumn, isWide && styles.primaryColumnWide]}>
              <View style={styles.profileCard}>
                <View style={styles.profileTopRow}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{displayName.slice(0, 1).toUpperCase()}</Text>
                  </View>
                  <View style={styles.profileIdentity}>
                    <Text style={styles.profileName}>Welcome, {displayName}!</Text>
                    <Text style={styles.profileEmail}>
                      {account?.email ?? 'You are browsing as a guest'}
                    </Text>
                  </View>
                </View>
                <View style={styles.profileDivider} />
                <Text style={styles.profileHint}>
                  {account
                    ? 'Your account details and FreshCart activity are shown here.'
                    : 'Sign in when you are ready to keep your details and orders together.'}
                </Text>
                {accountError ? <Text style={styles.accountError}>{accountError}</Text> : null}
                {signOutError ? <Text style={styles.accountError}>{signOutError}</Text> : null}
                {account ? (
                  <Pressable
                    accessibilityRole="button"
                    disabled={signingOut}
                    onPress={() => void signOut()}
                    style={({ pressed }) => [
                      styles.signOutButton,
                      pressed && styles.pressed,
                      signingOut && styles.disabledButton,
                    ]}>
                    <Text style={styles.signOutButtonText}>
                      {signingOut ? 'Signing out…' : 'Sign out'}
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              <View style={styles.card}>
                <View style={styles.cardHeading}>
                  <View>
                    <Text style={styles.cardTitle}>Account details</Text>
                    <Text style={styles.cardSubtitle}>Your profile information</Text>
                  </View>
                  <View style={styles.cardIcon}><Text style={styles.cardIconText}>●</Text></View>
                </View>
                <DetailRow label="Account type" value={roleLabel} icon="◉" />
                <DetailRow label="Email address" value={account?.email ?? 'Not added yet'} icon="✉" />
                <DetailRow label="Phone number" value={account?.phone || 'Not added yet'} icon="☎" last />
              </View>

              <View style={styles.card}>
                <View style={styles.cardHeading}>
                  <View>
                    <Text style={styles.cardTitle}>Delivery address</Text>
                    <Text style={styles.cardSubtitle}>Where should we bring your fresh picks?</Text>
                  </View>
                  <View style={[styles.cardIcon, styles.addressIcon]}>
                    <Text style={[styles.cardIconText, styles.addressIconText]}>⌖</Text>
                  </View>
                </View>
                <View style={styles.addressEmpty}>
                  {account?.address ? (
                    <>
                      <Text style={styles.addressTitle}>Saved delivery address</Text>
                      <Text style={styles.addressValue}>{account.address}</Text>
                    </>
                  ) : (
                    <>
                      <Text style={styles.addressTitle}>No saved address yet</Text>
                      <Text style={styles.addressHint}>
                        Add your address during checkout to make your next order easier.
                      </Text>
                    </>
                  )}
                </View>
              </View>
            </View>

            <View style={[styles.secondaryColumn, isWide && styles.secondaryColumnWide]}>
              <View style={styles.cartCard}>
                <View style={styles.cartCardTop}>
                  <View>
                    <Text style={styles.cartEyebrow}>YOUR SHOPPING</Text>
                    <Text style={styles.cartTitle}>Cart snapshot</Text>
                  </View>
                  <View style={styles.cartIcon}><Text style={styles.cartIconText}>🛒</Text></View>
                </View>
                <View style={styles.cartMetrics}>
                  <View style={styles.cartMetric}>
                    <Text style={styles.cartMetricValue}>{itemCount}</Text>
                    <Text style={styles.cartMetricLabel}>items</Text>
                  </View>
                  <View style={styles.metricDivider} />
                  <View style={styles.cartMetric}>
                    <Text style={styles.cartMetricValue}>₹{subtotal}</Text>
                    <Text style={styles.cartMetricLabel}>cart total</Text>
                  </View>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push('/cart')}
                  style={({ pressed }) => [styles.cartButton, pressed && styles.pressed]}>
                  <Text style={styles.cartButtonText}>View my cart</Text>
                  <Text style={styles.cartButtonArrow}>→</Text>
                </Pressable>
              </View>

              <View style={styles.noteCard}>
                <View style={styles.noteIcon}><Text style={styles.noteIconText}>✦</Text></View>
                <View style={styles.noteCopy}>
                  <Text style={styles.noteTitle}>Freshness made simple</Text>
                  <Text style={styles.noteBody}>
                    Browse the store and add your favourites whenever you like.
                  </Text>
                </View>
              </View>

              {account && account.role !== 'admin' ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    router.push(account.role === 'business' ? '/incoming-orders' : '/orders')
                  }
                  style={({ pressed }) => [styles.shopButton, pressed && styles.pressed]}>
                  <Text style={styles.shopButtonText}>
                    {account.role === 'business' ? t('incomingOrders') : t('myOrders')}
                  </Text>
                  <Text style={styles.shopButtonArrow}>→</Text>
                </Pressable>
              ) : null}
              {account && account.role !== 'admin' ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push('/b2b-supplier')}
                  style={({ pressed }) => [styles.shopButton, pressed && styles.pressed]}>
                  <Text style={styles.shopButtonText}>Wholesale / B2B Partner</Text>
                  <Text style={styles.shopButtonArrow}>→</Text>
                </Pressable>
              ) : null}
              {account && account.role === 'customer' ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push('/delivery')}
                  style={({ pressed }) => [styles.shopButton, pressed && styles.pressed]}>
                  <Text style={styles.shopButtonText}>{t('deliveryPartnerMode')}</Text>
                  <Text style={styles.shopButtonArrow}>→</Text>
                </Pressable>
              ) : null}

              <View style={styles.languageRow}>
                <Text style={styles.languageLabel}>{t('language')}</Text>
                <LanguageToggle />
              </View>

              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/')}
                style={({ pressed }) => [styles.shopButton, pressed && styles.pressed]}>
                <Text style={styles.shopButtonText}>Continue shopping</Text>
                <Text style={styles.shopButtonArrow}>→</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function DetailRow({
  icon,
  label,
  last = false,
  value,
}: {
  icon: string;
  label: string;
  last?: boolean;
  value: string;
}) {
  return (
    <View style={[styles.detailRow, last && styles.detailRowLast]}>
      <View style={styles.detailIcon}><Text style={styles.detailIconText}>{icon}</Text></View>
      <View style={styles.detailCopy}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={styles.detailValue}>{value}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  languageRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 4 },
  languageLabel: { flexShrink: 1, color: DARK_GREEN, fontSize: 13, fontWeight: '700' },
  safeArea: {
    flex: 1,
    backgroundColor: '#f6f8f5',
  },
  pageScroll: {
    flexGrow: 1,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 112,
  },
  content: {
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
  },
  contentWide: {
    maxWidth: 1050,
  },
  brandRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandMark: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GREEN,
  },
  brandMarkText: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: '800',
  },
  brandName: {
    color: DARK_GREEN,
    fontSize: 16,
    fontWeight: '800',
    lineHeight: 20,
  },
  brandCaption: {
    color: '#839087',
    fontSize: 8,
    fontWeight: '700',
    letterSpacing: 1.1,
    marginTop: 1,
  },
  demoBadge: {
    marginLeft: 'auto',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: '#e7f4e8',
  },
  demoBadgeText: {
    color: GREEN,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  heading: {
    marginTop: 30,
    marginBottom: 20,
  },
  eyebrow: {
    color: GREEN,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.3,
  },
  title: {
    color: '#203128',
    fontSize: 30,
    fontWeight: '800',
    lineHeight: 38,
    marginTop: 4,
  },
  subtitle: {
    color: '#79867d',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 3,
  },
  mainGrid: {
    gap: 14,
  },
  mainGridWide: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 18,
  },
  primaryColumn: {
    flex: 1,
    gap: 13,
  },
  primaryColumnWide: {
    flex: 1.35,
  },
  secondaryColumn: {
    gap: 13,
  },
  secondaryColumnWide: {
    flex: 0.85,
  },
  profileCard: {
    padding: 18,
    borderRadius: 20,
    backgroundColor: DARK_GREEN,
  },
  profileTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
  },
  avatar: {
    width: 58,
    height: 58,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2b7746',
  },
  avatarText: {
    color: '#ffffff',
    fontSize: 25,
    fontWeight: '800',
  },
  profileIdentity: {
    flex: 1,
  },
  profileName: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '800',
  },
  profileEmail: {
    color: '#c4dfca',
    fontSize: 11,
    marginTop: 3,
  },
  profileDivider: {
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.16)',
    marginVertical: 14,
  },
  profileHint: {
    color: '#e1efe4',
    fontSize: 11,
    lineHeight: 17,
  },
  accountError: {
    color: '#ffd0c7',
    fontSize: 10,
    lineHeight: 15,
    marginTop: 8,
  },
  signOutButton: {
    alignSelf: 'flex-start',
    marginTop: 14,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  signOutButtonText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '700',
  },
  disabledButton: {
    opacity: 0.6,
  },
  card: {
    paddingHorizontal: 16,
    paddingTop: 16,
    borderWidth: 1,
    borderColor: '#e7ece7',
    borderRadius: 18,
    backgroundColor: '#ffffff',
  },
  cardHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 9,
  },
  cardTitle: {
    color: '#26392c',
    fontSize: 14,
    fontWeight: '800',
  },
  cardSubtitle: {
    color: '#89948b',
    fontSize: 10,
    lineHeight: 15,
    marginTop: 2,
  },
  cardIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#eaf5eb',
  },
  cardIconText: {
    color: GREEN,
    fontSize: 15,
    fontWeight: '700',
  },
  detailRow: {
    minHeight: 57,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderBottomWidth: 1,
    borderBottomColor: '#eff2ef',
  },
  detailRowLast: {
    borderBottomWidth: 0,
  },
  detailIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f3f7f3',
  },
  detailIconText: {
    color: '#66816c',
    fontSize: 15,
  },
  detailCopy: {
    flex: 1,
  },
  detailLabel: {
    color: '#8a958c',
    fontSize: 9,
  },
  detailValue: {
    color: '#35473a',
    fontSize: 11,
    fontWeight: '700',
    marginTop: 2,
  },
  addressIcon: {
    backgroundColor: '#f1f0e5',
  },
  addressIconText: {
    color: '#9b883e',
    fontSize: 21,
  },
  addressEmpty: {
    paddingVertical: 15,
    paddingHorizontal: 13,
    marginBottom: 15,
    borderRadius: 12,
    backgroundColor: '#f7f9f6',
  },
  addressTitle: {
    color: '#455649',
    fontSize: 11,
    fontWeight: '700',
  },
  addressValue: {
    color: '#829087',
    fontSize: 10,
    lineHeight: 16,
    marginTop: 4,
  },
  addressHint: {
    color: '#829087',
    fontSize: 10,
    lineHeight: 15,
    marginTop: 4,
  },
  cartCard: {
    padding: 17,
    borderRadius: 18,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e7ece7',
  },
  cartCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cartEyebrow: {
    color: GREEN,
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  cartTitle: {
    color: '#26392c',
    fontSize: 14,
    fontWeight: '800',
    marginTop: 3,
  },
  cartIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#eaf5eb',
  },
  cartIconText: {
    fontSize: 19,
  },
  cartMetrics: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 18,
    marginBottom: 15,
  },
  cartMetric: {
    flex: 1,
  },
  cartMetricValue: {
    color: DARK_GREEN,
    fontSize: 20,
    fontWeight: '800',
  },
  cartMetricLabel: {
    color: '#89948b',
    fontSize: 9,
    marginTop: 2,
  },
  metricDivider: {
    width: 1,
    height: 34,
    backgroundColor: '#e9eee9',
    marginHorizontal: 12,
  },
  cartButton: {
    minHeight: 43,
    borderRadius: 12,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: GREEN,
  },
  cartButtonText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
  cartButtonArrow: {
    color: '#ffffff',
    fontSize: 18,
  },
  noteCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    padding: 15,
    borderRadius: 16,
    backgroundColor: '#edf5e9',
  },
  noteIcon: {
    width: 31,
    height: 31,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#dcebd6',
  },
  noteIconText: {
    color: GREEN,
    fontSize: 16,
  },
  noteCopy: {
    flex: 1,
  },
  noteTitle: {
    color: '#35573a',
    fontSize: 11,
    fontWeight: '800',
  },
  noteBody: {
    color: '#708675',
    fontSize: 10,
    lineHeight: 15,
    marginTop: 3,
  },
  shopButton: {
    minHeight: 46,
    paddingHorizontal: 15,
    borderRadius: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#d8e6d9',
    backgroundColor: '#ffffff',
  },
  shopButtonText: {
    color: DARK_GREEN,
    fontSize: 11,
    fontWeight: '700',
  },
  shopButtonArrow: {
    color: GREEN,
    fontSize: 18,
  },
  pressed: {
    opacity: 0.78,
  },
});
