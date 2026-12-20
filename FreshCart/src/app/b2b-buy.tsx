import { useCallback, useEffect, useMemo, useState } from 'react';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText as Text } from '@/components/app-text';
import { Button, Card, Chips, Field, Notice, StatusBadge, Tabs, ui } from '@/components/b2b-ui';
import { BusinessMobileMenu, BusinessSidebar } from '@/components/business-sidebar';
import { LocalizedText } from '@/components/localized-text';
import { Palette } from '@/constants/palette';
import { useResponsiveBreakpoint } from '@/hooks/use-responsive-breakpoint';
import {
  KERALA_DISTRICTS, ORDER_COLUMNS, PRODUCT_COLUMNS, SUPPLIER_COLUMNS, generatePoNumber, packMargin, rupees,
  syncOrderToInventory, typeLabel, type B2BOrder, type B2BProduct, type B2BSupplier,
} from '@/lib/b2b';
import { getErrorMessage } from '@/lib/errors';
import { fetchBusinessContext } from '@/lib/orders';
import { supabase } from '@/lib/supabase';

type Tab = 'browse' | 'orders';
type TypeFilter = 'all' | 'manufacturer' | 'distributor';
const STEPS = ['pending', 'confirmed', 'dispatched', 'delivered'];

export default function BuyWholesaleScreen() {
  const isWide = useResponsiveBreakpoint(850);
  const [business, setBusiness] = useState<{ id: string; name: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('browse');
  const [notice, setNotice] = useState('');
  const [isError, setIsError] = useState(false);
  const say = useCallback((text: string, error = false) => { setNotice(text); setIsError(error); }, []);

  useEffect(() => {
    void (async () => {
      try {
        const context = await fetchBusinessContext();
        if (context.kind === 'ready') setBusiness({ id: context.businessId, name: context.businessName });
        else say('An approved business account is required to buy wholesale stock.', true);
      } catch (error) {
        say(getErrorMessage(error, 'Unable to load your business.'), true);
      } finally {
        setLoading(false);
      }
    })();
  }, [say]);

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={s.safe}>
      <View style={s.frame}>
        {isWide ? <BusinessSidebar active="b2b" /> : null}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={s.page}>
          <Pressable onPress={() => router.replace('/incoming-orders')}><Text style={s.back}>← Incoming orders</Text></Pressable>
          <Text style={ui.eyebrow}>BUSINESS STUDIO</Text>
          <Text style={ui.title}>Buy Wholesale (B2B)</Text>
          <Text style={ui.subtitle}>Restock {business?.name ?? 'your shop'} directly from manufacturers and distributors.</Text>
          {!isWide ? <View style={{ alignItems: 'flex-start', marginTop: 10 }}><BusinessMobileMenu active="b2b" /></View> : null}
          <Notice text={notice} error={isError} />
          {loading ? <ActivityIndicator color={Palette.green} /> : business ? (
            <>
              <Tabs<Tab> value={tab} onChange={setTab} tabs={[{ key: 'browse', label: 'Browse Suppliers & Catalog' }, { key: 'orders', label: 'My Purchase Orders & Sync' }]} />
              {tab === 'browse' ? <BrowseTab business={business} say={say} onPlaced={() => setTab('orders')} /> : <OrdersTab business={business} say={say} />}
            </>
          ) : null}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

function BrowseTab({ business, say, onPlaced }: { business: { id: string }; say: (m: string, e?: boolean) => void; onPlaced: () => void }) {
  const [suppliers, setSuppliers] = useState<B2BSupplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [district, setDistrict] = useState('');
  const [type, setType] = useState<TypeFilter>('all');
  const [selected, setSelected] = useState<B2BSupplier | null>(null);

  useEffect(() => {
    void (async () => {
      const { data, error } = await supabase.from('b2b_suppliers').select(SUPPLIER_COLUMNS).eq('approval_status', 'approved').eq('is_active', true).order('company_name');
      if (error) say(getErrorMessage(error, 'Unable to load suppliers.'), true);
      setSuppliers((data ?? []) as B2BSupplier[]);
      setLoading(false);
    })();
  }, [say]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter((x) =>
      (type === 'all' || x.supplier_type === type) && (!district || x.district === district) &&
      (!q || `${x.company_name} ${x.district ?? ''} ${x.taluk ?? ''}`.toLowerCase().includes(q)));
  }, [suppliers, search, district, type]);

  if (selected) return <SupplierCatalog business={business} supplier={selected} say={say} onBack={() => setSelected(null)} onPlaced={onPlaced} />;

  return (
    <>
      <Field label="Search suppliers" value={search} onChangeText={setSearch} placeholder="Company, district or taluk" />
      <Chips<TypeFilter> value={type} onChange={setType} options={[{ key: 'all', label: 'All' }, { key: 'manufacturer', label: 'Manufacturers' }, { key: 'distributor', label: 'Distributors' }]} />
      <Chips<string> value={district} onChange={(d) => setDistrict(d === district ? '' : d)} options={KERALA_DISTRICTS.map((d) => ({ key: d, label: d }))} />
      {loading ? <ActivityIndicator color={Palette.green} /> : filtered.length === 0 ? <Text style={ui.meta}>No approved suppliers match your filters.</Text> : filtered.map((x) => (
        <Card key={x.id}>
          <View style={s.split}>
            <View style={{ flex: 1 }}>
              <Text style={ui.cardTitle}>{x.company_name}</Text>
              <Text style={ui.meta}>{typeLabel(x.supplier_type)} · {x.district ?? 'Kerala'}{x.phone ? ` · ${x.phone}` : ''}</Text>
            </View>
            <Button label="View catalog" onPress={() => setSelected(x)} />
          </View>
        </Card>
      ))}
    </>
  );
}

function SupplierCatalog({ business, supplier, say, onBack, onPlaced }: {
  business: { id: string }; supplier: B2BSupplier; say: (m: string, e?: boolean) => void; onBack: () => void; onPlaced: () => void;
}) {
  const [products, setProducts] = useState<B2BProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [address, setAddress] = useState('');
  const [terms, setTerms] = useState('Advance');
  const [notes, setNotes] = useState('');
  const [placing, setPlacing] = useState(false);

  useEffect(() => {
    void (async () => {
      const { data, error } = await supabase.from('b2b_products').select(PRODUCT_COLUMNS).eq('supplier_id', supplier.id).eq('is_active', true).gt('available_stock', 0).order('name');
      if (error) say(getErrorMessage(error, 'Unable to load the catalog.'), true);
      setProducts((data ?? []) as B2BProduct[]);
      setLoading(false);
    })();
  }, [supplier.id, say]);

  const lines = products.filter((p) => (qty[p.id] ?? 0) > 0);
  const total = lines.reduce((sum, p) => sum + Number(p.wholesale_price) * qty[p.id], 0);

  function change(p: B2BProduct, delta: number) {
    const current = qty[p.id] ?? 0;
    let next = current + delta;
    if (next > 0 && next < p.min_order_qty) next = delta > 0 ? p.min_order_qty : 0;
    next = Math.max(0, Math.min(next, p.available_stock));
    setQty((q) => ({ ...q, [p.id]: next }));
  }

  async function place() {
    if (!lines.length) return say('Add at least one product to your purchase order.', true);
    if (!address.trim()) return say('Enter a delivery address for this order.', true);
    setPlacing(true);
    try {
      const { data: order, error } = await supabase.from('b2b_orders').insert({
        po_number: generatePoNumber(), retailer_business_id: business.id, supplier_id: supplier.id, status: 'pending',
        payment_terms: terms.trim() || null, total_amount: total, delivery_address: address.trim(), notes: notes.trim() || null,
        synced_to_inventory: false,
      }).select('id').single();
      if (error) throw error;
      const { error: itemError } = await supabase.from('b2b_order_items').insert(lines.map((p) => ({
        b2b_order_id: order.id, b2b_product_id: p.id, product_name: p.name, pack_size: p.pack_size, units_per_pack: p.units_per_pack,
        unit_wholesale_price: p.wholesale_price, mrp: p.mrp, pack_quantity: qty[p.id], line_total: Number(p.wholesale_price) * qty[p.id],
      })));
      if (itemError) {
        await supabase.from('b2b_orders').delete().eq('id', order.id);
        throw itemError;
      }
      say(`Purchase order sent to ${supplier.company_name}.`);
      onPlaced();
    } catch (error) {
      say(getErrorMessage(error, 'Unable to place this purchase order.'), true);
    } finally {
      setPlacing(false);
    }
  }

  return (
    <>
      <Pressable onPress={onBack}><Text style={s.back}>← All suppliers</Text></Pressable>
      <Text style={ui.cardTitle}>{supplier.company_name} · {typeLabel(supplier.supplier_type)}</Text>
      <View style={{ height: 10 }} />
      {loading ? <ActivityIndicator color={Palette.green} /> : products.length === 0 ? <Text style={ui.meta}>This supplier has no products in stock.</Text> : (
        <View style={s.grid}>
          {products.map((p) => {
            const { margin, percent } = packMargin(p);
            const q = qty[p.id] ?? 0;
            return (
              <View key={p.id} style={[s.productCard, q > 0 && s.productCardActive]}>
                <View style={s.imageBox}>
                  {p.image_url ? (
                    <Image source={{ uri: p.image_url }} contentFit="cover" accessibilityLabel={p.name} style={StyleSheet.absoluteFill} />
                  ) : (
                    <Ionicons name="cube-outline" size={44} color="#9aa89c" />
                  )}
                  <Text style={[s.marginBadge, margin <= 0 && { backgroundColor: Palette.danger }]}>{percent.toFixed(0)}% margin</Text>
                </View>
                <View style={s.cardBody}>
                  <LocalizedText numberOfLines={2} style={ui.cardTitle} text={p.name} suffix={p.brand ? ` · ${p.brand}` : ''} />
                  <LocalizedText style={ui.meta} text={p.pack_size ?? 'Pack'} suffix={` · ${p.units_per_pack} units/pack`} />
                  <View style={s.chipRow}>
                    <Text style={s.chip}>Min {p.min_order_qty}</Text>
                    <Text style={s.chip}>{p.available_stock} in stock</Text>
                  </View>
                  <View style={s.priceRow}>
                    <Text style={s.price}>{rupees(p.wholesale_price)}</Text>
                    <Text style={ui.meta}>/ pack</Text>
                  </View>
                  <Text style={s.earn}>MRP {rupees(p.mrp)} · Earn {rupees(margin)}/pack</Text>
                  {q > 0 ? (
                    <View style={s.stepperRow}>
                      <Button kind="ghost" label="−" onPress={() => change(p, -1)} />
                      <Text style={s.qty}>{q}</Text>
                      <Button kind="ghost" label="+" onPress={() => change(p, 1)} />
                    </View>
                  ) : (
                    <View style={{ marginTop: 6 }}><Button label="Add to order" onPress={() => change(p, 1)} /></View>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      )}
      {lines.length ? (
        <Card>
          <Text style={ui.cardTitle}>Purchase order · {lines.length} item(s)</Text>
          <Text style={s.price}>Total {rupees(total)}</Text>
          <View style={{ height: 10 }} />
          <Field label="Delivery address *" value={address} onChangeText={setAddress} multiline />
          <Text style={ui.label}>Payment terms</Text>
          <Chips<string> value={terms} onChange={setTerms} options={['Advance', 'Cash on delivery', 'Credit 15 days'].map((t) => ({ key: t, label: t }))} />
          <Field label="Notes" value={notes} onChangeText={setNotes} multiline />
          <Button label={placing ? 'Placing...' : 'Submit Purchase Order'} disabled={placing} onPress={() => void place()} />
        </Card>
      ) : null}
    </>
  );
}

function OrdersTab({ business, say }: { business: { id: string }; say: (m: string, e?: boolean) => void }) {
  const [orders, setOrders] = useState<B2BOrder[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('b2b_orders').select(ORDER_COLUMNS).eq('retailer_business_id', business.id).order('created_at', { ascending: false });
    if (error) say(getErrorMessage(error, 'Unable to load your purchase orders.'), true);
    const rows = (data ?? []) as unknown as B2BOrder[];
    setOrders(rows);
    const ids = [...new Set(rows.map((o) => o.supplier_id))];
    if (ids.length) {
      const { data: sup } = await supabase.from('b2b_suppliers').select('id, company_name').in('id', ids);
      setNames(Object.fromEntries((sup ?? []).map((r: { id: string; company_name: string }) => [r.id, r.company_name])));
    }
    setLoading(false);
  }, [business.id, say]);

  useEffect(() => { void load(); }, [load]);

  async function sync(order: B2BOrder) {
    setBusy(order.id);
    try {
      const ids = order.b2b_order_items.map((i) => i.b2b_product_id).filter((id): id is string => !!id);
      const { data } = ids.length ? await supabase.from('b2b_products').select(PRODUCT_COLUMNS).in('id', ids) : { data: [] };
      await syncOrderToInventory(order, new Map(((data ?? []) as B2BProduct[]).map((p) => [p.id, p])));
      say(`${order.po_number} stock added to your store inventory.`);
      await load();
    } catch (error) {
      say(getErrorMessage(error, 'Unable to sync stock to your store.'), true);
    } finally {
      setBusy(null);
    }
  }

  if (loading) return <ActivityIndicator color={Palette.green} />;
  if (!orders.length) return <Text style={ui.meta}>You have not placed any purchase orders yet.</Text>;
  return (
    <>
      {orders.map((o) => {
        const stepIndex = STEPS.indexOf(o.status);
        return (
          <Card key={o.id}>
            <View style={s.split}>
              <View style={{ flex: 1 }}>
                <Text style={ui.cardTitle}>{o.po_number}</Text>
                <Text style={ui.meta}>{names[o.supplier_id] ?? 'Supplier'} · {new Date(o.created_at).toLocaleDateString()} · {rupees(o.total_amount)}</Text>
              </View>
              <StatusBadge status={o.status} />
            </View>
            {o.status !== 'rejected' ? (
              <View style={s.steps}>
                {STEPS.map((step, i) => (
                  <Text key={step} style={[s.step, i <= stepIndex && s.stepDone]}>{i <= stepIndex ? '● ' : '○ '}{step}</Text>
                ))}
              </View>
            ) : null}
            {o.b2b_order_items.map((i) => (
              <Text key={i.id} style={s.line}>{i.pack_quantity} × {i.product_name} → +{i.pack_quantity * i.units_per_pack} units</Text>
            ))}
            {o.status === 'delivered' && !o.synced_to_inventory ? (
              <Pressable disabled={busy === o.id} onPress={() => void sync(o)} style={[s.syncButton, busy === o.id && { opacity: 0.6 }]}>
                <Text style={s.syncText}>{busy === o.id ? 'Syncing...' : 'Sync Stock to My Store'}</Text>
              </Pressable>
            ) : null}
            {o.synced_to_inventory ? <Text style={s.synced}>✓ Stock synced to your store</Text> : null}
          </Card>
        );
      })}
    </>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 20 },
  productCard: { width: 190, shadowColor: '#0b3d1a', shadowOpacity: 0.08, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, backgroundColor: '#fff', borderRadius: 18, borderWidth: 1, borderColor: '#e6ede4', overflow: 'hidden' },
  productCardActive: { borderColor: Palette.green, borderWidth: 2 },
  imageBox: { height: 120, backgroundColor: '#eef2ec', alignItems: 'center', justifyContent: 'center' },
  marginBadge: { position: 'absolute', top: 10, left: 10, backgroundColor: Palette.green, color: '#fff', fontSize: 11, fontWeight: '800', paddingVertical: 4, paddingHorizontal: 10, borderRadius: 999, overflow: 'hidden' },
  cardBody: { padding: 10, gap: 4 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 4 },
  stepperRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14, marginTop: 8 },
  earn: { color: '#6b776d', fontSize: 11, fontWeight: '600' },
  chip: { backgroundColor: '#eef6ee', color: Palette.darkGreen, fontSize: 11, fontWeight: '700', paddingVertical: 4, paddingHorizontal: 10, borderRadius: 999, overflow: 'hidden' },
  orderPanel: { minWidth: 190, alignItems: 'flex-end', padding: 14, borderRadius: 14, backgroundColor: '#f5f9f4', borderWidth: 1, borderColor: '#e1ebdf' },
  safe: { flex: 1, backgroundColor: '#f6faf5' },
  frame: { flex: 1, flexDirection: 'row' },
  page: { padding: 18, maxWidth: 960, width: '100%' },
  back: { color: Palette.green, fontWeight: '700', marginBottom: 10 },
  split: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  price: { color: Palette.darkGreen, fontSize: 18, fontWeight: '900', marginTop: 6 },
  margin: { color: Palette.green, fontSize: 12, fontWeight: '800', marginTop: 2 },
  qty: { minWidth: 30, textAlign: 'center', fontWeight: '900', fontSize: 16, color: Palette.text },
  line: { color: Palette.text, fontSize: 13, marginTop: 6 },
  steps: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 10 },
  step: { color: '#9aa79c', fontSize: 12, fontWeight: '700', textTransform: 'capitalize' },
  stepDone: { color: Palette.green },
  syncButton: { backgroundColor: '#16a34a', borderRadius: 12, paddingVertical: 13, alignItems: 'center', marginTop: 12 },
  syncText: { color: '#fff', fontWeight: '900', fontSize: 15 },
  synced: { color: Palette.green, fontWeight: '800', marginTop: 10, fontSize: 13 },
});
