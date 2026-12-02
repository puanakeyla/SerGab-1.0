import { randomUUID } from 'expo-crypto';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { s, Tombol, type Pengolahan } from '@/components/Pengolahan';
import { api, pesanKegagalan } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { warna } from '@/theme';

const angka = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 });
const ISIAN = [['no_mo', 'Nomor MO', 'MO/00832/02/2026/ADA08001'], ['no_tm_ada', 'Nomor TM ADA', ''], ['no_tm_gudang', 'Nomor TM Gudang', '']] as const;

/**
 * Gabungkan LHPK jadi MO, versi mobile dari GabungMoForm (web). Dibuka dari tahap Operasi di
 * pengolahan-detail; pengolahan itu wajib ikut dan Makloon-nya mengunci daftar kandidat.
 */
export default function MoPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const detail = useApi<{ data: Pengolahan }>(`/pengolahan-gabah/${id}`);
  const p = detail.data?.data;
  const kandidat = useApi<{ data: Pengolahan[] }>(p?.makloon ? `/mo/kandidat?makloon_user_id=${p.makloon.id}` : null);
  const [selected, setSelected] = useState<Set<number>>(() => new Set([Number(id)]));
  const [cari, setCari] = useState('');
  const [form, setForm] = useState({ no_mo: '', no_tm_ada: '', no_tm_gudang: '' });
  const [proses, setProses] = useState(false);
  const kunci = useRef({ buat: randomUUID(), kirim: randomUUID() });

  if (!p) {
    return <View style={s.layar}>{detail.error ? <Text style={s.error}>{detail.error}</Text> : <ActivityIndicator color={warna.primary} />}</View>;
  }

  const rows = [p, ...(kandidat.data?.data ?? []).filter((k) => k.id !== p.id)];
  const terlihat = rows.filter((r) => (r.lhpk?.no_lhpk ?? r.no_pengolahan).toLowerCase().includes(cari.trim().toLowerCase()));
  const dipilih = rows.filter((r) => selected.has(r.id));
  const totalOlah = dipilih.reduce((n, r) => n + Number(r.lhpk?.kuantum_olah_kg ?? 0), 0);
  const totalHgl = dipilih.reduce((n, r) => n + Number(r.hgl?.hgl_kg ?? 0), 0);
  const lengkap = !!(form.no_mo.trim() && form.no_tm_ada.trim() && form.no_tm_gudang.trim());

  const toggle = (rid: number) => setSelected((lama) => {
    const baru = new Set(lama);
    if (rid === p.id) return baru;
    if (baru.has(rid)) baru.delete(rid);
    else baru.add(rid);
    return baru;
  });

  async function kirim() {
    setProses(true);
    try {
      const mo = await api<{ data: { id: number } }>('/mo', {
        method: 'POST',
        body: { ...form, makloon_user_id: p!.makloon?.id, pengolahan_gabah_ids: [...selected] },
        idempotencyKey: kunci.current.buat,
      });
      await api(`/mo/${mo.data.id}/kirim`, { method: 'POST', idempotencyKey: kunci.current.kirim });
      kunci.current = { buat: randomUUID(), kirim: randomUUID() };
      Alert.alert('MO terkirim', `MO ${form.no_mo} dibuat dari ${selected.size} LHPK dan dikirim ke Pengadaan.`);
      router.back();
    } catch (e) {
      // Kunci idempotensi tidak diganti: tekan lagi saat sinyal pulih tidak membuat MO ganda.
      Alert.alert('Gagal membuat MO', pesanKegagalan(e));
    } finally {
      setProses(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={s.layar} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: 'Gabungkan ke MO' }} />
      <View style={s.kartu}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <Text style={[s.subjudul, { flexShrink: 1 }]}>Gabungkan LHPK jadi MO</Text>
          <Text style={s.badge}>Dipilih: {selected.size}</Text>
        </View>
        <Text style={s.redup}>Pilih LHPK dari makloon yang sama, lalu isi nomor MO dan TM. Ketuk nomor LHPK untuk melihat detail.</Text>
        {p.makloon
          ? <Text style={[s.badge, { alignSelf: 'flex-start' }]}>Makloon: {p.makloon.nama_maklon}</Text>
          : <Text style={s.error}>Makloon pengolahan ini belum diisi, jadi belum bisa digabung ke MO.</Text>}
        <TextInput style={s.input} value={cari} onChangeText={setCari} placeholder="Cari No. LHPK" accessibilityLabel="Cari No. LHPK" />
      </View>

      {kandidat.error && <Text style={s.error}>{kandidat.error}</Text>}
      {terlihat.map((r) => {
        const aktif = selected.has(r.id);
        return (
          <Pressable
            key={r.id}
            onPress={() => toggle(r.id)}
            disabled={r.id === p.id}
            style={[s.kartu, { flexDirection: 'row', gap: 10, alignItems: 'center' }, aktif && { borderColor: warna.primary, borderWidth: 2 }]}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: aktif, disabled: r.id === p.id }}
          >
            <Text style={[gaya.centang, aktif && gaya.centangAktif]}>{aktif ? '✓' : ''}</Text>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[s.id, { color: warna.primary, textDecorationLine: 'underline' }]} onPress={() => router.push({ pathname: '/pengolahan-detail', params: { id: String(r.id) } })}>
                {r.lhpk?.no_lhpk ?? r.no_pengolahan}
              </Text>
              <Text style={s.redup}>{r.makloon?.nama_maklon ?? '—'}{r.id === p.id ? ' · pengolahan ini' : ''}</Text>
              <Text style={s.redup}>Gabah diolah <Text style={s.nilai}>{angka(Number(r.lhpk?.kuantum_olah_kg ?? 0))}</Text> · HGL <Text style={s.nilai}>{angka(Number(r.hgl?.hgl_kg ?? 0))}</Text></Text>
            </View>
          </Pressable>
        );
      })}
      {kandidat.loading && <ActivityIndicator color={warna.primary} />}

      <View style={s.kartu}>
        {ISIAN.map(([key, label, placeholder]) => (
          <View key={key} style={{ gap: 4 }}>
            <Text style={s.label}>{label}</Text>
            <TextInput style={s.input} value={form[key]} onChangeText={(v) => setForm({ ...form, [key]: v })} placeholder={placeholder || undefined} autoCapitalize="characters" accessibilityLabel={label} />
          </View>
        ))}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {([['TOTAL GABAH DIOLAH', totalOlah], ['TOTAL KUANTUM HGL', totalHgl]] as const).map(([label, nilai]) => (
            <View key={label} style={[s.ringkas, { flex: 1 }]}>
              <Text style={[s.label, { fontSize: 11, fontWeight: '700' }]}>{label}</Text>
              <Text style={[s.judul, { fontSize: 19 }]}>{angka(nilai)}</Text>
            </View>
          ))}
        </View>
        <Tombol
          label={proses ? 'Mengirim...' : 'Buat & Kirim ke Pengadaan'}
          mati={proses || !lengkap || !p.makloon}
          onPress={() => Alert.alert('Buat MO dan kirim ke Pengadaan?', `MO ${form.no_mo} dari ${selected.size} LHPK (${angka(totalOlah)} kg gabah diolah, ${angka(totalHgl)} kg HGL).`, [
            { text: 'Batal', style: 'cancel' },
            { text: 'Buat & kirim', onPress: () => void kirim() },
          ])}
        />
      </View>
    </ScrollView>
  );
}

const gaya = {
  centang: { width: 24, height: 24, borderRadius: 6, borderWidth: 1, borderColor: warna.garis, textAlign: 'center' as const, lineHeight: 22, color: '#fff', fontWeight: '700' as const, overflow: 'hidden' as const },
  centangAktif: { backgroundColor: warna.primary, borderColor: warna.primary },
};
