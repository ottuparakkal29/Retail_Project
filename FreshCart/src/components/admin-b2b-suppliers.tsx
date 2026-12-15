import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppText as Text } from '@/components/app-text';
import { Button, Card, Notice, StatusBadge, ui } from '@/components/b2b-ui';
import { Palette } from '@/constants/palette';
import { SUPPLIER_COLUMNS, typeLabel, type B2BSupplier } from '@/lib/b2b';
import { getErrorMessage } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

export function AdminB2BSuppliers() {
  const [suppliers, setSuppliers] = useState<B2BSupplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [isError, setIsError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from('b2b_suppliers').select(SUPPLIER_COLUMNS).order('company_name');
    if (error) { setNotice(getErrorMessage(error, 'Unable to load B2B suppliers.')); setIsError(true); }
    setSuppliers((data ?? []) as B2BSupplier[]);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function decide(supplier: B2BSupplier, decision: 'approved' | 'rejected') {
    setBusy(supplier.id);
    try {
      const { error } = await supabase.from('b2b_suppliers').update({ approval_status: decision }).eq('id', supplier.id);
      if (error) throw error;
      setNotice(`${supplier.company_name} has been ${decision}.`);
      setIsError(false);
      await load();
    } catch (error) {
      setNotice(getErrorMessage(error, 'Unable to update this supplier.'));
      setIsError(true);
    } finally {
      setBusy(null);
    }
  }

  const groups: { title: string; rows: B2BSupplier[] }[] = [
    { title: 'Pending approval', rows: suppliers.filter((s) => s.approval_status === 'pending') },
    { title: 'Approved', rows: suppliers.filter((s) => s.approval_status === 'approved') },
    { title: 'Rejected', rows: suppliers.filter((s) => s.approval_status === 'rejected') },
  ];

  return (
    <View>
      <Notice text={notice} error={isError} />
      {loading ? <ActivityIndicator color={Palette.green} /> : groups.map((group) => (
        <View key={group.title} style={{ marginBottom: 14 }}>
          <Text style={ui.cardTitle}>{group.title} ({group.rows.length})</Text>
          <View style={{ height: 8 }} />
          {group.rows.length === 0 ? <Text style={ui.meta}>None.</Text> : group.rows.map((s) => (
            <Card key={s.id}>
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                <View style={{ flex: 1 }}>
                  <Text style={ui.cardTitle}>{s.company_name}</Text>
                  <Text style={ui.meta}>{typeLabel(s.supplier_type)} · {s.district ?? '—'}{s.phone ? ` · ${s.phone}` : ''}</Text>
                  <Text style={ui.meta}>GST: {s.gst_number ?? '—'} · License: {s.license_number ?? '—'}</Text>
                </View>
                <StatusBadge status={s.approval_status} />
              </View>
              <View style={[ui.row, { marginTop: 10 }]}>
                {s.approval_status !== 'approved' ? <Button label="Approve" disabled={busy === s.id} onPress={() => void decide(s, 'approved')} /> : null}
                {s.approval_status !== 'rejected' ? <Button kind="danger" label="Reject" disabled={busy === s.id} onPress={() => void decide(s, 'rejected')} /> : null}
              </View>
            </Card>
          ))}
        </View>
      ))}
      <Button kind="ghost" label="↻ Refresh" onPress={() => void load()} />
    </View>
  );
}
