import { useCallback, useEffect, useState } from 'react';
import * as DocumentPicker from 'expo-document-picker';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText as Text } from '@/components/app-text';
import { Button, Card, Chips, Field, Notice, StatusBadge, Tabs, ui } from '@/components/b2b-ui';
import { B2BSupplierSidebar } from '@/components/b2b-supplier-sidebar';
import { useResponsiveBreakpoint } from '@/hooks/use-responsive-breakpoint';
import { Palette } from '@/constants/palette';
import {
  KERALA_DISTRICTS, ORDER_COLUMNS, PRODUCT_COLUMNS, SUPPLIER_COLUMNS, fetchOwnSupplier, rupees, typeLabel,
  type B2BOrder, type B2BOrderStatus, type B2BProduct, type B2BSupplier, type SupplierType,
} from '@/lib/b2b';
import { getErrorMessage } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

type Tab = 'catalog' | 'orders' | 'profile';
const emptyProduct = { name: '', brand: '', category_name: '', wholesale_price: '', mrp: '', pack_size: '', units_per_pack: '1', min_order_qty: '1', available_stock: '0', image_url: '' };
const CATEGORY_OPTIONS = ['Medicines', 'Grocery', 'FMCG', 'Beverages'];
const IMAGE_BUCKET = 'b2b-products';
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export default function B2BSupplierScreen() {
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(true);
  const [supplier, setSupplier] = useState<B2BSupplier | null>(null);
  const [tab, setTab] = useState<Tab>('catalog');
  const [notice, setNotice] = useState('');
  const [isError, setIsError] = useState(false);

  const say = useCallback((text: string, error = false) => { setNotice(text); setIsError(error); }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchOwnSupplier();
      setSignedIn(result.signedIn);
      setSupplier(result.supplier);
    } catch (error) {
      say(getErrorMessage(error, 'Unable to load your supplier account.'), true);
    } finally {
      setLoading(false);
    }
  }, [say]);

  const isWide = useResponsiveBreakpoint(850);

  useEffect(() => { void load(); }, [load]);

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={s.safe}>
      <View style={{ flex: 1, flexDirection: 'row' }}>
      {isWide && supplier ? <B2BSupplierSidebar companyName={supplier.company_name} type={supplier.supplier_type} active={tab} onSelect={setTab} /> : null}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={s.page}>
        <Pressable onPress={() => router.replace('/profile')}><Text style={s.back}>← Back to account</Text></Pressable>
        <Text style={ui.eyebrow}>{supplier ? `WHOLESALE PARTNER · ${typeLabel(supplier.supplier_type).toUpperCase()}` : 'WHOLESALE / B2B PARTNER'}</Text>
        <Text style={ui.title}>{supplier ? supplier.company_name : 'Supplier Portal'}</Text>
        <Text style={ui.subtitle}>Sell wholesale stock to local FreshCart retailers.</Text>
        <Notice text={notice} error={isError} />
        {loading ? <ActivityIndicator color={Palette.green} style={{ marginTop: 30 }} /> : !signedIn ? (
          <Card>
            <Text style={ui.cardTitle}>Sign in required</Text>
            <Text style={ui.meta}>Sign in to register or open your wholesale partner profile.</Text>
            <View style={{ marginTop: 10, alignSelf: 'flex-start' }}><Button label="Go to sign in" onPress={() => router.replace('/')} /></View>
          </Card>
        ) : !supplier ? (
          <RegisterForm onDone={(created) => { setSupplier(created); say('Registration submitted. An admin will review your profile.'); }} onError={(m) => say(m, true)} />
        ) : (
          <>
            {supplier.approval_status !== 'approved' ? (
              <Notice error text={supplier.approval_status === 'rejected' ? 'Your profile was rejected. Update your details or contact support.' : 'Your profile is pending admin approval. Retailers can see your catalog once approved.'} />
            ) : null}
            {!isWide ? <Tabs<Tab> value={tab} onChange={setTab} tabs={[
              { key: 'catalog', label: 'Wholesale Catalog' },
              { key: 'orders', label: 'Incoming Retailer POs' },
              { key: 'profile', label: 'Company Profile' },
            ]} /> : null}
            {tab === 'catalog' ? <CatalogTab supplier={supplier} say={say} /> : null}
            {tab === 'orders' ? <OrdersTab supplier={supplier} say={say} /> : null}
            {tab === 'profile' ? <ProfileTab supplier={supplier} onSaved={setSupplier} say={say} /> : null}
          </>
        )}
      </ScrollView>
      </View>
    </SafeAreaView>
  );
}

type SupplierForm = { type: SupplierType; company: string; gst: string; license: string; district: string; phone: string };

function SupplierFields({ form, setForm, showType }: { form: SupplierForm; setForm: (f: SupplierForm) => void; showType: boolean }) {
  return (
    <>
      {showType ? (
        <>
          <Text style={ui.label}>Partner type *</Text>
          <Chips<SupplierType> value={form.type} onChange={(type) => setForm({ ...form, type })} options={[{ key: 'manufacturer', label: 'Manufacturer' }, { key: 'distributor', label: 'Distributor' }]} />
        </>
      ) : null}
      <Field label="Company name *" value={form.company} onChangeText={(company) => setForm({ ...form, company })} />
      <View style={ui.row}>
        <Field label="GST number" value={form.gst} onChangeText={(gst) => setForm({ ...form, gst: gst.toUpperCase() })} />
        <Field label="License number" value={form.license} onChangeText={(license) => setForm({ ...form, license })} />
      </View>
      <Text style={ui.label}>Kerala district *</Text>
      <Chips<string> value={form.district} onChange={(district) => setForm({ ...form, district })} options={KERALA_DISTRICTS.map((d) => ({ key: d, label: d }))} />
      <Field label="Phone * (10 digits)" keyboardType="phone-pad" value={form.phone} onChangeText={(phone) => setForm({ ...form, phone: phone.replace(/\D/g, '').slice(0, 10) })} />
    </>
  );
}

function validate(form: SupplierForm) {
  if (!form.company.trim() || !form.district || form.phone.length !== 10) return 'Enter company name, district and a 10-digit phone number.';
  if (!form.gst.trim() && !form.license.trim()) return 'Provide a GST number or a license number.';
  return '';
}

function RegisterForm({ onDone, onError }: { onDone: (s: B2BSupplier) => void; onError: (m: string) => void }) {
  const [form, setForm] = useState<SupplierForm>({ type: 'distributor', company: '', gst: '', license: '', district: '', phone: '' });
  const [saving, setSaving] = useState(false);

  async function submit() {
    const problem = validate(form);
    if (problem) return onError(problem);
    setSaving(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw new Error('Please sign in again.');
      const { data, error } = await supabase.from('b2b_suppliers').insert({
        user_id: userData.user.id, company_name: form.company.trim(), supplier_type: form.type,
        gst_number: form.gst.trim() || null, license_number: form.license.trim() || null,
        district: form.district, phone: form.phone, approval_status: 'pending', is_active: true,
      }).select(SUPPLIER_COLUMNS).single();
      if (error) throw error;
      onDone(data as B2BSupplier);
    } catch (error) {
      onError(getErrorMessage(error, 'Unable to register your company.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <Text style={ui.cardTitle}>Register as a Wholesale / B2B Partner</Text>
      <View style={{ height: 10 }} />
      <SupplierFields form={form} setForm={setForm} showType />
      <Button label={saving ? 'Submitting...' : 'Submit for approval'} disabled={saving} onPress={() => void submit()} />
    </Card>
  );
}

function CatalogTab({ supplier, say }: { supplier: B2BSupplier; say: (m: string, e?: boolean) => void }) {
  const [products, setProducts] = useState<B2BProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(emptyProduct);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [imageAsset, setImageAsset] = useState<DocumentPicker.DocumentPickerAsset | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('b2b_products').select(PRODUCT_COLUMNS).eq('supplier_id', supplier.id).order('name');
    if (error) say(getErrorMessage(error, 'Unable to load products.'), true);
    setProducts((data ?? []) as B2BProduct[]);
    setLoading(false);
  }, [supplier.id, say]);

  useEffect(() => { void load(); }, [load]);

  const set = (key: keyof typeof emptyProduct) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  function closeForm() {
    setShowForm(false);
    setEditingId(null);
    setForm(emptyProduct);
    setImageAsset(null);
  }

  async function pickImage() {
    const result = await DocumentPicker.getDocumentAsync({ type: 'image/*', copyToCacheDirectory: true, multiple: false });
    if (result.canceled) return;
    const picked = result.assets[0];
    if (picked.mimeType && !picked.mimeType.startsWith('image/')) return say('Please choose an image file.', true);
    if (picked.size && picked.size > MAX_IMAGE_BYTES) return say('Image must be 5 MB or smaller.', true);
    setImageAsset(picked);
    setForm((f) => ({ ...f, image_url: '' }));
  }

  async function uploadImage(file: DocumentPicker.DocumentPickerAsset) {
    const response = await fetch(file.uri);
    if (!response.ok) throw new Error('Could not read the selected image.');
    const blob = await response.blob();
    const path = `${supplier.id}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const { error } = await supabase.storage.from(IMAGE_BUCKET).upload(path, blob, { contentType: file.mimeType ?? 'image/jpeg', upsert: false });
    if (error) throw error;
    return supabase.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl;
  }

  async function save() {
    const wholesale = Number(form.wholesale_price), mrp = Number(form.mrp);
    const units = parseInt(form.units_per_pack, 10), minQty = parseInt(form.min_order_qty, 10), stock = parseInt(form.available_stock, 10);
    if (!form.name.trim() || !(wholesale > 0) || !(mrp > 0) || !(units >= 1) || !(minQty >= 1) || !(stock >= 0)) {
      return say('Enter a name, valid prices, units per pack (1+), min order qty (1+) and stock (0+).', true);
    }
    const pastedUrl = form.image_url.trim();
    if (!imageAsset && pastedUrl && !/^https?:\/\/\S+$/i.test(pastedUrl)) return say('Image URL must start with http:// or https://.', true);
    setSaving(true);
    try {
      const imageUrl = imageAsset ? await uploadImage(imageAsset) : pastedUrl || null;
      const payload = {
        name: form.name.trim(), brand: form.brand.trim() || null, category_name: form.category_name.trim() || null,
        wholesale_price: wholesale, mrp, pack_size: form.pack_size.trim() || null,
        units_per_pack: units, min_order_qty: minQty, available_stock: stock, image_url: imageUrl,
      };
      const { error } = editingId
        ? await supabase.from('b2b_products').update(payload).eq('id', editingId).eq('supplier_id', supplier.id)
        : await supabase.from('b2b_products').insert({ ...payload, supplier_id: supplier.id, is_active: true });
      if (error) throw error;
      say(editingId ? 'Product updated.' : 'Product added to your wholesale catalog.');
      closeForm();
      await load();
    } catch (error) {
      say(getErrorMessage(error, 'Unable to save this product.'), true);
    } finally {
      setSaving(false);
    }
  }

  async function toggle(product: B2BProduct) {
    const { error } = await supabase.from('b2b_products').update({ is_active: !product.is_active }).eq('id', product.id).eq('supplier_id', supplier.id);
    if (error) say(getErrorMessage(error, 'Unable to update this product.'), true);
    await load();
  }

  async function remove(product: B2BProduct) {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && !window.confirm(`Delete "${product.name}"?`)) return;
    const { error } = await supabase.from('b2b_products').delete().eq('id', product.id).eq('supplier_id', supplier.id);
    if (error) say(getErrorMessage(error, 'Unable to delete this product. It may be referenced by existing orders; deactivate it instead.'), true);
    else say('Product deleted.');
    await load();
  }

  function edit(product: B2BProduct) {
    setEditingId(product.id);
    setShowForm(true);
    setImageAsset(null);
    setForm({
      name: product.name, brand: product.brand ?? '', category_name: product.category_name ?? '',
      wholesale_price: String(product.wholesale_price), mrp: String(product.mrp), pack_size: product.pack_size ?? '',
      units_per_pack: String(product.units_per_pack), min_order_qty: String(product.min_order_qty), available_stock: String(product.available_stock),
      image_url: product.image_url ?? '',
    });
  }

  return (
    <>
      {!showForm ? (
        <Button label="+ Add Wholesale Product" onPress={() => setShowForm(true)} />
      ) : (
      <Card>
        <Text style={ui.cardTitle}>{editingId ? 'Edit wholesale product' : '+ Add wholesale product'}</Text>
        <View style={{ height: 10 }} />
        <View style={ui.row}>
          <Field label="Product name *" value={form.name} onChangeText={set('name')} />
          <Field label="Brand" value={form.brand} onChangeText={set('brand')} />
        </View>
        <Text style={ui.label}>Category</Text>
        <Chips<string> value={CATEGORY_OPTIONS.includes(form.category_name) ? form.category_name : ''} onChange={set('category_name')} options={CATEGORY_OPTIONS.map((c) => ({ key: c, label: c }))} />
        <Field label="Or type a category" value={form.category_name} onChangeText={set('category_name')} placeholder="e.g. Grocery" />
        <View style={ui.row}>
          <Field label="Wholesale pack price (₹) *" keyboardType="decimal-pad" value={form.wholesale_price} onChangeText={set('wholesale_price')} />
          <Field label="Retail MRP / unit (₹) *" keyboardType="decimal-pad" value={form.mrp} onChangeText={set('mrp')} />
          <Field label="Pack size label" value={form.pack_size} onChangeText={set('pack_size')} placeholder="e.g. 1 Box (10 Strips)" />
        </View>
        <View style={ui.row}>
          <Field label="Units per pack *" keyboardType="number-pad" value={form.units_per_pack} onChangeText={set('units_per_pack')} placeholder="10" />
          <Field label="Minimum order qty (MOQ) *" keyboardType="number-pad" value={form.min_order_qty} onChangeText={set('min_order_qty')} placeholder="1" />
          <Field label="Available stock (packs) *" keyboardType="number-pad" value={form.available_stock} onChangeText={set('available_stock')} />
        </View>
        <Text style={ui.label}>Product image</Text>
        <View style={ui.row}>
          <Button kind="ghost" label={imageAsset ? `Selected: ${imageAsset.name}` : 'Upload image'} onPress={() => void pickImage()} />
          {imageAsset ? <Button kind="ghost" label="Remove" onPress={() => setImageAsset(null)} /> : null}
        </View>
        {!imageAsset ? <Field label="Or paste image URL" value={form.image_url} onChangeText={set('image_url')} placeholder="https://..." autoCapitalize="none" /> : null}
        <View style={ui.row}>
          <Button label={saving ? 'Saving...' : editingId ? 'Save changes' : 'Add product'} disabled={saving} onPress={() => void save()} />
          <Button kind="ghost" label="Cancel" onPress={closeForm} />
        </View>
      </Card>
      )}
      {loading ? <ActivityIndicator color={Palette.green} /> : products.length === 0 ? <Text style={ui.meta}>No products yet.</Text> : products.map((p) => (
        <Card key={p.id}>
          <View style={s.split}>
            {p.image_url ? <Image source={{ uri: p.image_url }} contentFit="cover" style={{ width: 56, height: 56, borderRadius: 8, marginRight: 10 }} /> : null}
            <View style={{ flex: 1 }}>
              <Text style={ui.cardTitle}>{p.name}{p.brand ? ` · ${p.brand}` : ''}</Text>
              <Text style={ui.meta}>{p.category_name ?? 'Uncategorised'} · {p.pack_size ?? `${p.units_per_pack} units/pack`}</Text>
              <Text style={ui.meta}>{rupees(p.wholesale_price)} / pack · MRP {rupees(p.mrp)} × {p.units_per_pack} · Min {p.min_order_qty} · Stock {p.available_stock}</Text>
            </View>
            <StatusBadge status={p.is_active ? 'approved' : 'rejected'} />
          </View>
          <View style={[ui.row, { marginTop: 10 }]}>
            <Button kind="ghost" label="Edit" onPress={() => edit(p)} />
            <Button kind={p.is_active ? 'danger' : 'primary'} label={p.is_active ? 'Deactivate' : 'Activate'} onPress={() => void toggle(p)} />
            <Button kind="danger" label="Delete" onPress={() => void remove(p)} />
          </View>
        </Card>
      ))}
    </>
  );
}

const NEXT: Partial<Record<B2BOrderStatus, { status: B2BOrderStatus; label: string }>> = {
  pending: { status: 'confirmed', label: 'Confirm PO' },
  confirmed: { status: 'dispatched', label: 'Dispatch Stock' },
  dispatched: { status: 'delivered', label: 'Mark Delivered' },
};

function OrdersTab({ supplier, say }: { supplier: B2BSupplier; say: (m: string, e?: boolean) => void }) {
  const [orders, setOrders] = useState<B2BOrder[]>([]);
  const [shops, setShops] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('b2b_orders').select(ORDER_COLUMNS).eq('supplier_id', supplier.id).order('created_at', { ascending: false });
    if (error) say(getErrorMessage(error, 'Unable to load purchase orders.'), true);
    const rows = (data ?? []) as unknown as B2BOrder[];
    setOrders(rows);
    const ids = [...new Set(rows.map((o) => o.retailer_business_id))];
    if (ids.length) {
      const { data: shopRows } = await supabase.from('business_profiles').select('id, business_name').in('id', ids);
      setShops(Object.fromEntries((shopRows ?? []).map((r: { id: string; business_name: string }) => [r.id, r.business_name])));
    }
    setLoading(false);
  }, [supplier.id, say]);

  useEffect(() => { void load(); }, [load]);

  async function move(order: B2BOrder, status: B2BOrderStatus) {
    setBusy(order.id);
    try {
      const { error } = await supabase.from('b2b_orders').update({ status }).eq('id', order.id);
      if (error) throw error;
      say(`${order.po_number} marked ${status}.`);
      await load();
    } catch (error) {
      say(getErrorMessage(error, 'Unable to update this PO.'), true);
    } finally {
      setBusy(null);
    }
  }

  if (loading) return <ActivityIndicator color={Palette.green} />;
  if (!orders.length) return <Text style={ui.meta}>No purchase orders from retailers yet.</Text>;
  return (
    <>
      {orders.map((o) => {
        const next = NEXT[o.status];
        return (
          <Card key={o.id}>
            <View style={s.split}>
              <View style={{ flex: 1 }}>
                <Text style={ui.cardTitle}>{o.po_number}</Text>
                <Text style={ui.meta}>{shops[o.retailer_business_id] ?? 'Retailer'} · {new Date(o.created_at).toLocaleDateString()}</Text>
                {o.delivery_address ? <Text style={ui.meta}>Deliver to: {o.delivery_address}</Text> : null}
                {o.payment_terms ? <Text style={ui.meta}>Terms: {o.payment_terms}</Text> : null}
                {o.notes ? <Text style={ui.meta}>Note: {o.notes}</Text> : null}
              </View>
              <StatusBadge status={o.status} />
            </View>
            {o.b2b_order_items.map((i) => (
              <Text key={i.id} style={s.line}>{i.pack_quantity} × {i.product_name}{i.pack_size ? ` (${i.pack_size})` : ''} — {rupees(i.line_total)}</Text>
            ))}
            <Text style={[ui.cardTitle, { marginTop: 8 }]}>Total {rupees(o.total_amount)}</Text>
            {next || o.status === 'pending' ? (
              <View style={[ui.row, { marginTop: 10 }]}>
                {next ? <Button label={next.label} disabled={busy === o.id} onPress={() => void move(o, next.status)} /> : null}
                {o.status === 'pending' || o.status === 'confirmed' ? <Button kind="danger" label="Reject" disabled={busy === o.id} onPress={() => void move(o, 'rejected')} /> : null}
              </View>
            ) : null}
          </Card>
        );
      })}
    </>
  );
}

function ProfileTab({ supplier, onSaved, say }: { supplier: B2BSupplier; onSaved: (s: B2BSupplier) => void; say: (m: string, e?: boolean) => void }) {
  const [form, setForm] = useState<SupplierForm>({
    type: supplier.supplier_type, company: supplier.company_name, gst: supplier.gst_number ?? '',
    license: supplier.license_number ?? '', district: supplier.district ?? '', phone: supplier.phone ?? '',
  });
  const [saving, setSaving] = useState(false);

  async function save() {
    const problem = validate(form);
    if (problem) return say(problem, true);
    setSaving(true);
    try {
      const { data, error } = await supabase.from('b2b_suppliers').update({
        company_name: form.company.trim(), gst_number: form.gst.trim() || null, license_number: form.license.trim() || null,
        district: form.district, phone: form.phone,
      }).eq('id', supplier.id).select(SUPPLIER_COLUMNS).single();
      if (error) throw error;
      onSaved(data as B2BSupplier);
      say('Company profile updated.');
    } catch (error) {
      say(getErrorMessage(error, 'Unable to update your profile.'), true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <View style={s.split}>
        <View style={{ flex: 1 }}>
          <Text style={ui.cardTitle}>{typeLabel(supplier.supplier_type)}</Text>
          <Text style={ui.meta}>Approval status</Text>
        </View>
        <StatusBadge status={supplier.approval_status} />
      </View>
      <View style={{ height: 12 }} />
      <SupplierFields form={form} setForm={setForm} showType={false} />
      <Button label={saving ? 'Saving...' : 'Save profile'} disabled={saving} onPress={() => void save()} />
    </Card>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f6faf5' },
  page: { padding: 18, maxWidth: 900, width: '100%', alignSelf: 'center' },
  back: { color: Palette.green, fontWeight: '700', marginBottom: 10 },
  split: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  line: { color: Palette.text, fontSize: 13, marginTop: 6 },
});
