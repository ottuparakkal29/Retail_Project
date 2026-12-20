import { useCallback, useEffect, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, usePathname } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText as Text } from '@/components/app-text';
import { LanguageToggle } from '@/components/language-toggle';
import NotificationWrapper from '@/components/notification-wrapper';
import { useLanguage } from '@/context/LanguageContext';
import { useCart } from '@/contexts/cart-context';
import { useNavigationState } from '@/contexts/navigation-context';
import { dashboardHref, useDashboardRole } from '@/hooks/use-dashboard-role';
import { useResponsiveBreakpoint } from '@/hooks/use-responsive-breakpoint';
import { supabase } from '@/lib/supabase';

const GREEN = '#15803D';
const RED = '#DC2626';

type IconName = keyof typeof Ionicons.glyphMap;
type UserInfo = { id: string; email: string; name: string; avatarUrl: string };

export default function Navbar() {
  const pathname = usePathname();
  const isWide = useResponsiveBreakpoint(1200);
  const isDesktop = useResponsiveBreakpoint(760);
  const { query, setQuery, setAuthRequest } = useNavigationState();
  const { itemCount } = useCart();
  const { t } = useLanguage();
  const dashboardRole = useDashboardRole();
  const [user, setUser] = useState<UserInfo | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const authenticated = Boolean(user);

  useEffect(() => {
    let active = true;
    let requestId = 0;

    async function loadUser(sessionUser: { id: string; email?: string; user_metadata?: Record<string, unknown> } | null) {
      const currentRequest = ++requestId;
      if (!sessionUser) {
        setUser(null);
        return;
      }
      const metadata = sessionUser.user_metadata ?? {};
      const base: UserInfo = {
        id: sessionUser.id,
        email: sessionUser.email ?? '',
        name: String(metadata.full_name ?? metadata.name ?? ''),
        avatarUrl: String(metadata.avatar_url ?? metadata.picture ?? ''),
      };
      setUser(base);
      try {
        const { data } = await supabase
          .from('profiles')
          .select('full_name')
          .or(`auth_user_id.eq.${sessionUser.id},id.eq.${sessionUser.id}`)
          .maybeSingle();
        if (active && currentRequest === requestId && data?.full_name) {
          setUser({ ...base, name: data.full_name });
        }
      } catch (error) {
        console.error('Unable to load the navigation profile name.', error);
      }
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setTimeout(() => {
        if (active) void loadUser(session?.user ?? null);
      }, 0);
    });
    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) throw error;
      if (active) void loadUser(data.session?.user ?? null);
    }).catch((error: unknown) => {
      if (active) console.error('Unable to verify navigation authentication.', error);
    });
    return () => {
      active = false;
      requestId += 1;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  const handleUnreadChange = useCallback((count: number) => setUnreadCount(count), []);

  function showHome(clearSearch = false) {
    if (clearSearch) setQuery('');
    if (pathname !== '/') router.push('/');
  }

  function runSearch() {
    if (!query.trim()) showHome();
    else if (pathname !== '/search') router.push('/search');
  }

  function requestAuth(mode: 'login' | 'signup') {
    setAuthRequest(mode);
    if (pathname !== '/') router.push('/');
  }

  function go(path: Parameters<typeof router.push>[0]) {
    setMenuOpen(false);
    router.push(path);
  }

  async function signOut() {
    setMenuOpen(false);
    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) throw error;
      router.replace('/');
    } catch (error) {
      console.error('Unable to sign out.', error);
    }
  }

  const dashboardSelected =
    pathname === '/admin' || pathname === '/analytics' || pathname === '/products' ||
    pathname === '/b2b-supplier' || pathname === '/shop-updates';

  const viewingShop = pathname === '/shop' || pathname.startsWith('/shop/');

  const links: { key: string; label: string; icon: IconName; chevron?: boolean; selected: boolean; onPress: () => void }[] = [
    { key: 'home', label: t('home'), icon: 'home-outline', selected: pathname === '/', onPress: () => showHome(true) },
    ...(viewingShop
      ? [{ key: 'shop', label: t('shop'), icon: 'storefront-outline' as IconName, selected: true, onPress: () => {} }]
      : []),
    { key: 'categories', label: t('categories'), icon: 'grid-outline', selected: false, onPress: () => showHome(true) },
    { key: 'offers', label: t('offers'), icon: 'pricetag-outline', selected: pathname === '/offers', onPress: () => router.push('/offers') },
  ];
  if (dashboardRole) {
    links.push({
      key: 'dashboard',
      label: dashboardRole === 'admin' ? t('dashboard') : t('businessStudio'),
      icon: 'speedometer-outline',
      selected: dashboardSelected,
      onPress: () => router.push(dashboardHref(dashboardRole)),
    });
  }

  const navigation = (
    <View style={styles.navLinks}>
      {links.map((link) => (
        <Pressable
          key={link.key}
          accessibilityRole="link"
          accessibilityState={{ selected: link.selected }}
          onPress={link.onPress}
          style={[styles.navItem, link.selected && styles.navItemActive]}>
          <Ionicons name={link.icon} size={18} color={link.selected ? GREEN : '#374151'} />
          <Text style={[styles.navText, link.selected && styles.navTextActive]}>{link.label}</Text>
          {link.chevron ? <Ionicons name="chevron-down" size={14} color={link.selected ? GREEN : '#6B7280'} /> : null}
        </Pressable>
      ))}
    </View>
  );

  const search = (
    <View style={[styles.searchBar, isWide && styles.searchBarWide]}>
      <Ionicons name="search" size={18} color="#6B7280" />
      <TextInput
        accessibilityLabel={t('searchLabel')}
        placeholder={t('searchPlaceholderLong')}
        placeholderTextColor="#9CA3AF"
        value={query}
        onChangeText={setQuery}
        onSubmitEditing={runSearch}
        returnKeyType="search"
        style={styles.searchInput}
      />
      <Pressable accessibilityRole="button" accessibilityLabel={t('searchLabel')} onPress={runSearch} style={styles.searchButton}>
        <Text style={styles.searchButtonText}>{t('searchButton')}</Text>
      </Pressable>
    </View>
  );

  const displayName = user?.name || user?.email.split('@')[0] || '';
  const initial = (displayName || '?').slice(0, 1).toUpperCase();

  function Avatar({ size }: { size: number }) {
    return user?.avatarUrl ? (
      <Image source={{ uri: user.avatarUrl }} contentFit="cover" style={{ width: size, height: size, borderRadius: size / 2 }} />
    ) : (
      <View style={[styles.avatarFallback, { width: size, height: size, borderRadius: size / 2 }]}>
        <Text style={[styles.avatarInitial, { fontSize: size * 0.42 }]}>{initial}</Text>
      </View>
    );
  }

  const menuItems: { key: string; label: string; icon: IconName; badge?: number; show: boolean; onPress: () => void }[] = [
    { key: 'notifications', label: t('notifications'), icon: 'notifications-outline', badge: unreadCount, show: true, onPress: () => { setMenuOpen(false); setNotificationsOpen(true); } },
    { key: 'orders', label: t('myOrders'), icon: 'receipt-outline', show: true, onPress: () => go('/orders') },
    { key: 'cart', label: t('cart'), icon: 'cart-outline', badge: itemCount, show: true, onPress: () => go('/cart') },
    { key: 'delivery', label: t('deliveryPartner'), icon: 'bicycle-outline', show: true, onPress: () => go('/delivery') },
    { key: 'business', label: t('myBusiness'), icon: 'storefront-outline', show: dashboardRole === 'business' || dashboardRole === 'supplier', onPress: () => dashboardRole && go(dashboardHref(dashboardRole)) },
    { key: 'profile', label: t('profile'), icon: 'person-outline', show: true, onPress: () => go('/profile') },
  ];

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <View style={styles.topStrip}>
        <View style={styles.topGroup}>
          <Ionicons name="leaf" size={14} color={GREEN} />
          <Text style={styles.topText}>{t('navTagline')}</Text>
        </View>
        <View style={styles.topGroup}>
          {isDesktop ? (
            <>
              <Ionicons name="headset-outline" size={15} color="#374151" />
              <Text style={styles.topText}>{t('support247')}</Text>
              <Ionicons name="help-circle-outline" size={15} color="#374151" style={styles.topGap} />
              <Text style={styles.topText}>{t('needHelp')}</Text>
            </>
          ) : null}
          <View style={styles.topGap}><LanguageToggle /></View>
        </View>
      </View>
      <View style={styles.content}>
        <View style={styles.header}>
          <Pressable accessibilityRole="link" accessibilityLabel="FreshCart home" onPress={() => showHome(true)} style={styles.brand}>
            <View style={styles.logoMark}>
              <Ionicons name="cart" size={34} color={GREEN} />
              <Ionicons name="leaf" size={15} color="#22C55E" style={styles.logoLeaf} />
            </View>
            <Text style={styles.brandName}>FreshCart</Text>
          </Pressable>
          {isWide ? search : null}
          {isWide ? navigation : null}
          {authenticated ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open account menu"
              accessibilityState={{ expanded: menuOpen }}
              onPress={() => setMenuOpen((open) => !open)}
              style={styles.avatarTrigger}>
              <View style={styles.avatarRing}><Avatar size={38} /></View>
              <Ionicons name="chevron-down" size={14} color="#374151" />
              {unreadCount > 0 ? <View style={styles.triggerDot} /> : null}
            </Pressable>
          ) : (
            <Pressable accessibilityRole="button" onPress={() => requestAuth('login')} style={styles.signInButton}>
              <Ionicons name="log-in-outline" size={18} color="#FFFFFF" />
              <Text style={styles.signInText}>{t('signIn')}</Text>
            </Pressable>
          )}
        </View>
        {!isWide ? (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.compactNav}>
              {navigation}
            </ScrollView>
            {search}
          </>
        ) : null}

        {menuOpen && user ? (
          <>
            <Pressable accessibilityLabel="Close account menu" onPress={() => setMenuOpen(false)} style={styles.backdrop} />
            <View style={styles.menu}>
              <View style={styles.menuHeader}>
                <Avatar size={44} />
                <View style={styles.menuHeaderText}>
                  <Text numberOfLines={1} style={styles.menuName}>{displayName}</Text>
                  <Text numberOfLines={1} style={styles.menuEmail}>{user.email}</Text>
                </View>
              </View>
              <View style={styles.divider} />
              {menuItems.filter((item) => item.show).map((item) => (
                <Pressable
                  key={item.key}
                  accessibilityRole="menuitem"
                  onPress={item.onPress}
                  style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [styles.menuItem, (hovered || pressed) && styles.menuItemHover]}>
                  <Ionicons name={item.icon} size={20} color="#374151" />
                  <Text style={styles.menuLabel}>{item.label}</Text>
                  {item.badge ? (
                    <View style={styles.badge}><Text style={styles.badgeText}>{item.badge > 99 ? '99+' : item.badge}</Text></View>
                  ) : null}
                </Pressable>
              ))}
              <View style={styles.divider} />
              <Pressable
                accessibilityRole="menuitem"
                onPress={() => void signOut()}
                style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [styles.menuItem, (hovered || pressed) && styles.menuItemHover]}>
                <Ionicons name="log-out-outline" size={20} color={RED} />
                <Text style={[styles.menuLabel, { color: RED }]}>{t('logout')}</Text>
              </Pressable>
            </View>
          </>
        ) : null}
      </View>
      {authenticated ? (
        <NotificationWrapper
          hideTrigger
          open={notificationsOpen}
          onOpenChange={setNotificationsOpen}
          onUnreadChange={handleUnreadChange}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: '#FFFFFF', zIndex: 9999, elevation: 20, borderBottomWidth: 1, borderBottomColor: '#E5E7EB' },
  topStrip: { width: '100%', minHeight: 38, paddingHorizontal: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#F0FDF4', borderBottomWidth: 1, borderBottomColor: '#DCFCE7' },
  topGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  topGap: { marginLeft: 14 },
  topText: { color: '#374151', fontSize: 12, fontWeight: '600' },
  content: { width: '100%', maxWidth: 1320, alignSelf: 'center', paddingHorizontal: 20, position: 'relative', zIndex: 9999 },
  header: { minHeight: 76, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14, paddingVertical: 10 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logoMark: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  logoLeaf: { position: 'absolute', top: 0, left: 5 },
  brandName: { color: '#14532D', fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  navLinks: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  compactNav: { paddingBottom: 8 },
  navItem: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 14, borderRadius: 21 },
  navItemActive: { backgroundColor: '#DCFCE7' },
  navText: { color: '#374151', fontSize: 14, fontWeight: '600' },
  navTextActive: { color: GREEN, fontWeight: '800' },
  searchBar: { height: 46, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 999, backgroundColor: '#FFFFFF', paddingLeft: 16, paddingRight: 4, marginBottom: 10 },
  searchBarWide: { flex: 1, minWidth: 260, maxWidth: 560, marginBottom: 0 },
  searchInput: { flex: 1, minWidth: 0, fontFamily: 'Poppins_400Regular', color: '#111827', fontSize: 13 },
  searchButton: { height: 38, paddingHorizontal: 22, borderRadius: 999, backgroundColor: GREEN, alignItems: 'center', justifyContent: 'center' },
  searchButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  avatarTrigger: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  avatarRing: { padding: 2, borderRadius: 999, borderWidth: 2, borderColor: '#BBF7D0' },
  avatarFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: GREEN },
  avatarInitial: { color: '#FFFFFF', fontWeight: '800' },
  triggerDot: { position: 'absolute', top: 0, left: 30, width: 10, height: 10, borderRadius: 5, backgroundColor: RED, borderWidth: 2, borderColor: '#FFFFFF' },
  signInButton: { height: 42, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 20, borderRadius: 999, backgroundColor: GREEN },
  signInText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  backdrop: { position: 'absolute', top: -200, left: -4000, width: 8000, height: 4000, zIndex: 1 },
  menu: { position: 'absolute', top: 76, right: 16, width: 290, paddingVertical: 8, borderRadius: 16, borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: '#FFFFFF', zIndex: 9999, elevation: 20, shadowColor: '#111827', shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.16, shadowRadius: 24 },
  menuHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  menuHeaderText: { flex: 1, minWidth: 0 },
  menuName: { color: '#111827', fontSize: 15, fontWeight: '800' },
  menuEmail: { color: '#6B7280', fontSize: 12, marginTop: 2 },
  divider: { height: 1, marginVertical: 6, backgroundColor: '#E5E7EB' },
  menuItem: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 8, paddingHorizontal: 10, borderRadius: 10 },
  menuItemHover: { backgroundColor: '#F0FDF4' },
  menuLabel: { flex: 1, color: '#111827', fontSize: 14, fontWeight: '600' },
  badge: { minWidth: 20, height: 20, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: RED },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
});
