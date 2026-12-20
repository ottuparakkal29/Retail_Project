import { useCallback, useEffect, useState } from 'react';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText as Text } from '@/components/app-text';
import { useLanguage } from '@/context/LanguageContext';
import { LocalizedText } from '@/components/localized-text';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { useCart, type CartProduct } from '@/contexts/cart-context';
import { useNavigationState } from '@/contexts/navigation-context';
import { getErrorMessage } from '@/lib/errors';
import { getProductImageUrl } from '@/lib/images';
import {
  PRODUCT_REQUEST_COLUMNS,
  formatLocation,
  toSearchPattern,
  type ProductRequest,
} from '@/lib/product-requests';
import { supabase } from '@/lib/supabase';

type ShopRow = {
  id: string;
  business_name: string;
  business_type: string | null;
  district: string | null;
  taluk: string | null;
  village: string | null;
};

type ProductResult = {
  id: string;
  name: string;
  price: number | string;
  unit: string;
  stock_quantity: number | string | null;
  image_path: string | null;
  business_id: string;
  business_profiles: ShopRow | ShopRow[] | null;
};

type Tab = 'products' | 'shops';

const GREEN = '#138a39';
const SHOP_COLUMNS = 'id, business_name, business_type, district, taluk, village';

function firstOf<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export default function SearchScreen() {
  const { query, setQuery, district, taluk, village } = useNavigationState();
  const { addItem, error: cartError, dismissError } = useCart();
  const { t } = useLanguage();
  const [tab, setTab] = useState<Tab>('products');
  const [products, setProducts] = useState<ProductResult[]>([]);
  const [shops, setShops] = useState<ShopRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [addedId, setAddedId] = useState('');
  const [conflictProduct, setConflictProduct] = useState<CartProduct | null>(null);
  const [replacingCart, setReplacingCart] = useState(false);

  const [profileId, setProfileId] = useState<string | null>(null);
  const [myRequests, setMyRequests] = useState<ProductRequest[]>([]);
  const [shopNames, setShopNames] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [sending, setSending] = useState(false);
  const [requestNotice, setRequestNotice] = useState('');
  const [requestError, setRequestError] = useState('');

  const term = query.trim();

  useEffect(() => {
    const pattern = toSearchPattern(term);
    if (!pattern) {
      setProducts([]);
      setShops([]);
      setLoadError('');
      return;
    }
    let active = true;
    setLoading(true);
    setLoadError('');

    async function run() {
      let productQuery = supabase
        .from('products')
        .select(
          `id, name, price, unit, stock_quantity, image_path, business_id,
           business_profiles!inner ( ${SHOP_COLUMNS} )`,
        )
        .eq('is_active', true)
        .eq('business_profiles.approval_status', 'approved')
        .or(`name.ilike.${pattern},description.ilike.${pattern}`);
      let shopQuery = supabase
        .from('business_profiles')
        .select(SHOP_COLUMNS)
        .eq('approval_status', 'approved')
        .or(`business_name.ilike.${pattern},business_type.ilike.${pattern}`);
      if (district) {
        productQuery = productQuery.eq('business_profiles.district', district);
        shopQuery = shopQuery.eq('district', district);
      }
      if (taluk) {
        productQuery = productQuery.eq('business_profiles.taluk', taluk);
        shopQuery = shopQuery.eq('taluk', taluk);
      }
      if (village) {
        productQuery = productQuery.eq('business_profiles.village', village);
        shopQuery = shopQuery.eq('village', village);
      }
      const [productResult, shopResult] = await Promise.all([
        productQuery.order('name').limit(60),
        shopQuery.order('business_name').limit(30),
      ]);
      if (productResult.error) throw productResult.error;
      if (shopResult.error) throw shopResult.error;
      if (!active) return;
      setProducts((productResult.data ?? []) as unknown as ProductResult[]);
      setShops((shopResult.data ?? []) as ShopRow[]);
    }

    void run()
      .catch((error: unknown) => {
        if (active) setLoadError(getErrorMessage(error, 'Unable to search right now.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [term, district, taluk, village]);

  const loadMyRequests = useCallback(async () => {
    const { data: sessionData } = await supabase.auth.getSession();
    const user = sessionData.session?.user;
    if (!user) {
      setProfileId(null);
      setMyRequests([]);
      return;
    }
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id, role')
      .eq('auth_user_id', user.id)
      .maybeSingle();
    if (profileError) throw profileError;
    if (!profile || String(profile.role ?? '').trim().toLowerCase() !== 'customer') {
      setProfileId(null);
      setMyRequests([]);
      return;
    }
    setProfileId(profile.id);
    const { data, error } = await supabase
      .from('product_requests')
      .select(PRODUCT_REQUEST_COLUMNS)
      .eq('customer_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) throw error;
    const rows = (data ?? []) as ProductRequest[];
    setMyRequests(rows);

    const ids = Array.from(
      new Set(rows.map((row) => row.fulfilled_by_business_id).filter((id): id is string => Boolean(id))),
    );
    if (ids.length) {
      const { data: shopRows, error: shopError } = await supabase
        .from('business_profiles')
        .select('id, business_name')
        .in('id', ids);
      if (shopError) throw shopError;
      setShopNames(Object.fromEntries((shopRows ?? []).map((shop) => [shop.id, shop.business_name])));
    }
  }, []);

  useEffect(() => {
    const refresh = () =>
      void loadMyRequests().catch((error: unknown) =>
        console.error('Unable to load product requests.', error),
      );
    refresh();
    const { data: sub } = supabase.auth.onAuthStateChange(() => {
      setTimeout(refresh, 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadMyRequests]);

  async function resolveCustomerProfileId() {
    if (profileId) return profileId;
    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user?.id) return null;
    const { data: profile } = await supabase
      .from('profiles')
      .select('id, role')
      .eq('auth_user_id', user.id)
      .maybeSingle();
    if (!profile || String(profile.role ?? '').trim().toLowerCase() !== 'customer') return null;
    setProfileId(profile.id);
    return profile.id as string;
  }

  async function sendRequest() {
    if (!term) return;
    setSending(true);
    setRequestError('');
    setRequestNotice('');
    try {
      const customerId = await resolveCustomerProfileId();
      if (!customerId) {
        setRequestError('Sign in with a customer account to send a request.');
        return;
      }
      const { error } = await supabase.from('product_requests').insert({
        customer_id: customerId,
        product_name: term,
        notes: notes.trim() || null,
        district: district || null,
        taluk: taluk || null,
        village: village || null,
      });
      if (error) throw error;
      setNotes('');
      setRequestNotice('Request sent! Nearby shopkeepers will see your request.');
      await loadMyRequests();
    } catch (error) {
      setRequestError(getErrorMessage(error, 'Unable to send your request. Please try again.'));
    } finally {
      setSending(false);
    }
  }

  async function addToCart(row: ProductResult) {
    dismissError();
    const cartProduct: CartProduct = {
      id: row.id,
      name: row.name,
      unit: row.unit,
      price: Number(row.price),
      stock: row.stock_quantity == null ? null : Number(row.stock_quantity),
      image: getProductImageUrl(row.image_path),
      businessId: row.business_id,
    };
    const result = await addItem(cartProduct);
    if (result === 'shop-conflict') setConflictProduct(cartProduct);
    else if (result === 'ok') flashAdded(row.id);
  }

  async function replaceCartWith(product: CartProduct) {
    setReplacingCart(true);
    try {
      if ((await addItem(product, { replaceCart: true })) === 'ok') flashAdded(product.id);
    } finally {
      setReplacingCart(false);
      setConflictProduct(null);
    }
  }

  function flashAdded(id: string) {
    setAddedId(id);
    setTimeout(() => setAddedId((current) => (current === id ? '' : current)), 1800);
  }

  const areaLabel = formatLocation([village, taluk, district]) || 'all of Kerala';

  const requestCard = term ? (
    <View style={[styles.requestCard, !products.length && !loading && styles.requestCardProminent]}>
      <Text style={styles.requestTitle}>Can’t find what you’re looking for? Request it!</Text>
      <Text style={styles.muted}>
        Local shops in {areaLabel} will see your request for “{term}”.
      </Text>
      <TextInput
        accessibilityLabel="Request notes"
        placeholder="Optional notes (quantity, brand…)"
        placeholderTextColor="#8b958d"
        value={notes}
        onChangeText={setNotes}
        style={styles.input}
      />
      {requestNotice ? <Text style={styles.successText}>{requestNotice}</Text> : null}
      {requestError ? <Text style={styles.errorText}>{requestError}</Text> : null}
      <Pressable
        accessibilityRole="button"
        disabled={sending}
        onPress={() => void sendRequest()}
        style={({ pressed }) => [styles.primaryButton, (pressed || sending) && styles.pressed]}>
        <Text style={styles.primaryButtonText}>
          {sending ? 'Sending…' : 'Send Request to Local Shops'}
        </Text>
      </Pressable>
    </View>
  ) : null;

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
        <View style={styles.content}>
          <Text style={styles.title}>{term ? `Results for “${term}”` : 'Search shops or products'}</Text>
          <Text style={styles.muted}>Approved shops in {areaLabel}</Text>
          {!term ? (
            <TextInput
              accessibilityLabel="Search"
              placeholder="Search shops or products..."
              placeholderTextColor="#8b958d"
              onSubmitEditing={(event) => setQuery(event.nativeEvent.text)}
              returnKeyType="search"
              style={styles.input}
            />
          ) : null}

          {term ? (
            <View style={styles.tabs}>
              {(['products', 'shops'] as Tab[]).map((key) => {
                const count = key === 'products' ? products.length : shops.length;
                return (
                  <Pressable
                    key={key}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: tab === key }}
                    onPress={() => setTab(key)}
                    style={[styles.tab, tab === key && styles.tabActive]}>
                    <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>
                      {key === 'products' ? 'Products across shops' : 'Shops'} ({count})
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {cartError ? (
            <Pressable accessibilityRole="alert" onPress={dismissError} style={styles.errorNotice}>
              <Text style={styles.errorText}>{cartError}</Text>
            </Pressable>
          ) : null}
          {loadError ? <Text style={styles.errorText}>{loadError}</Text> : null}
          {loading ? <Text style={styles.muted}>Searching…</Text> : null}

          {term && !loading && tab === 'products' ? (
            products.length ? (
              <View style={styles.grid}>
                {products.map((row) => {
                  const shop = firstOf(row.business_profiles);
                  const image = getProductImageUrl(row.image_path);
                  const stock = row.stock_quantity == null ? null : Number(row.stock_quantity);
                  const soldOut = stock !== null && stock <= 0;
                  return (
                    <View key={row.id} style={styles.card}>
                      {image ? (
                        <Image accessibilityLabel={row.name} source={{ uri: image }} contentFit="cover" style={styles.image} />
                      ) : (
                        <View style={[styles.image, styles.placeholder]}>
                          <Text style={styles.placeholderText}>✳</Text>
                        </View>
                      )}
                      <View style={styles.cardBody}>
                        <LocalizedText numberOfLines={2} style={styles.productName} text={row.name} />
                        <Text style={styles.price}>
                          ₹{Number(row.price).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                          <LocalizedText style={styles.muted} prefix=" / " text={row.unit} />
                        </Text>
                        <Text style={soldOut ? styles.errorText : styles.stockText}>
                          {soldOut ? 'Out of stock' : stock !== null && stock <= 5 ? `Only ${stock} left` : 'In stock'}
                        </Text>
                        {shop ? (
                          <View style={styles.shopBadge}>
                            <LocalizedText numberOfLines={1} style={styles.shopBadgeName} text={shop.business_name} />
                            <Text numberOfLines={1} style={styles.shopBadgeLocation}>
                              ⌖ {formatLocation([shop.village, shop.taluk, shop.district])}
                            </Text>
                          </View>
                        ) : null}
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Add ${row.name} to cart`}
                          disabled={soldOut}
                          onPress={() => void addToCart(row)}
                          style={({ pressed }) => [styles.addButton, (pressed || soldOut) && styles.pressed]}>
                          <Text style={styles.addButtonText}>
                            {addedId === row.id ? `${t('added')} ✓` : `${t('addToCart')} +`}
                          </Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="link"
                          onPress={() => router.push({ pathname: '/shop', params: { id: row.business_id } })}>
                          <Text style={styles.link}>Visit Shop →</Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : (
              <Text style={styles.muted}>No products match “{term}” in this area.</Text>
            )
          ) : null}

          {term && !loading && tab === 'shops' ? (
            shops.length ? (
              <View style={styles.grid}>
                {shops.map((shop) => (
                  <Pressable
                    key={shop.id}
                    accessibilityRole="link"
                    onPress={() => router.push({ pathname: '/shop', params: { id: shop.id } })}
                    style={styles.card}>
                    <View style={styles.cardBody}>
                      <LocalizedText style={styles.productName} text={shop.business_name} />
                      <Text style={styles.muted}>{shop.business_type || 'Business'}</Text>
                      <Text style={styles.shopBadgeLocation}>
                        ⌖ {formatLocation([shop.village, shop.taluk, shop.district]) || 'Location not listed'}
                      </Text>
                      <Text style={styles.link}>Visit Shop →</Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            ) : (
              <Text style={styles.muted}>No shops match “{term}” in this area.</Text>
            )
          ) : null}

          {requestCard}

          {myRequests.length ? (
            <View style={styles.myRequests}>
              <Text style={styles.sectionTitle}>My Product Requests</Text>
              {myRequests.map((request) => {
                const fulfilledBy = request.fulfilled_by_business_id
                  ? shopNames[request.fulfilled_by_business_id] ?? 'a local shop'
                  : null;
                const fulfilled = request.status === 'fulfilled';
                return (
                  <View key={request.id} style={styles.requestRow}>
                    <View style={styles.flex}>
                      <Text style={styles.productName}>{request.product_name}</Text>
                      {request.notes ? <Text style={styles.muted}>{request.notes}</Text> : null}
                    </View>
                    <View style={[styles.statusBadge, fulfilled && styles.statusBadgeDone]}>
                      <Text style={[styles.statusText, fulfilled && styles.statusTextDone]}>
                        {fulfilled ? `Available at ${fulfilledBy ?? 'a local shop'}` : 'Open'}
                      </Text>
                    </View>
                    {fulfilled && request.fulfilled_by_business_id ? (
                      <Pressable
                        onPress={() =>
                          router.push({ pathname: '/shop', params: { id: request.fulfilled_by_business_id! } })
                        }>
                        <Text style={styles.link}>Visit →</Text>
                      </Pressable>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : null}
        </View>
      </ScrollView>
      <ConfirmDialog
        confirmLabel="Start new cart"
        destructive
        loading={replacingCart}
        message={`Your cart already has items from another shop. Adding ${
          conflictProduct?.name ?? 'this item'
        } will clear it and start a new cart with this shop.`}
        onCancel={() => setConflictProduct(null)}
        onConfirm={() => conflictProduct && void replaceCartWith(conflictProduct)}
        title="Start a new cart?"
        visible={conflictProduct !== null}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#f5f8f4' },
  page: { padding: 20, paddingBottom: 100 },
  content: { width: '100%', maxWidth: 1100, alignSelf: 'center', gap: 14 },
  flex: { flex: 1 },
  title: { color: '#07552c', fontSize: 24, fontWeight: '800' },
  muted: { color: '#68756b', fontSize: 12 },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#dce4dd' },
  tabActive: { backgroundColor: GREEN, borderColor: GREEN },
  tabText: { color: '#26392c', fontSize: 12, fontWeight: '600' },
  tabTextActive: { color: '#ffffff' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  card: { flexGrow: 1, flexBasis: 220, maxWidth: 340, backgroundColor: '#ffffff', borderRadius: 14, borderWidth: 1, borderColor: '#e2e9e3', overflow: 'hidden' },
  image: { width: '100%', height: 140 },
  placeholder: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#eaf3ea' },
  placeholderText: { color: '#8fb99a', fontSize: 34 },
  cardBody: { padding: 12, gap: 6 },
  productName: { color: '#17331e', fontSize: 14, fontWeight: '700' },
  price: { color: GREEN, fontSize: 16, fontWeight: '800' },
  stockText: { color: GREEN, fontSize: 11, fontWeight: '600' },
  shopBadge: { backgroundColor: '#f0f8ee', borderRadius: 10, padding: 8 },
  shopBadgeName: { color: '#07552c', fontSize: 12, fontWeight: '700' },
  shopBadgeLocation: { color: '#68756b', fontSize: 11 },
  addButton: { backgroundColor: GREEN, borderRadius: 18, paddingVertical: 9, alignItems: 'center' },
  addButtonText: { color: '#ffffff', fontSize: 12, fontWeight: '700' },
  link: { color: GREEN, fontSize: 12, fontWeight: '700' },
  pressed: { opacity: 0.6 },
  requestCard: { gap: 10, padding: 16, borderRadius: 14, backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#dce4dd' },
  requestCardProminent: { backgroundColor: '#f0f8ee', borderColor: GREEN, borderWidth: 2 },
  requestTitle: { color: '#07552c', fontSize: 16, fontWeight: '800' },
  input: { height: 44, borderWidth: 1, borderColor: '#dce4dd', borderRadius: 12, paddingHorizontal: 14, backgroundColor: '#ffffff', color: '#253129', fontSize: 14 },
  primaryButton: { backgroundColor: GREEN, borderRadius: 22, paddingVertical: 12, alignItems: 'center' },
  primaryButtonText: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
  successText: { color: GREEN, fontSize: 12, fontWeight: '700' },
  errorText: { color: '#b3261e', fontSize: 12 },
  errorNotice: { padding: 10, borderRadius: 10, backgroundColor: '#fdecea' },
  myRequests: { gap: 8 },
  sectionTitle: { color: '#17331e', fontSize: 16, fontWeight: '800' },
  requestRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#e2e9e3', flexWrap: 'wrap' },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: '#fff4d6' },
  statusBadgeDone: { backgroundColor: '#e3f5e6' },
  statusText: { color: '#8a6100', fontSize: 11, fontWeight: '700' },
  statusTextDone: { color: '#0e6b2c' },
});
