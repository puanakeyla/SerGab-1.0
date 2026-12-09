import { randomUUID } from 'expo-crypto';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { hariIni, s, Tombol } from '@/components/Pengolahan';
import { api, pesanKegagalan } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/useApi';
import { warna } from '@/theme';

type Mo = {
  id: number;
  no_mo: string;
  makloon: { id: number; nama_maklon: string } | null;
  no_tm_ada: string | null;
  no_tm_gudang: string | null;
  current_stage: string;
  status: string;
  total_kuantum_olah_kg: number;
  total_hgl_kg: number;
  no_out: string | null;
  tanggal_out: string | null;
  penolakan_terakhir: { catatan: string; ditolak_pada: string } | null;
  anggota: { id: number; no_pengolahan: string; no_lhpk: string | null; gudang: string | null; kuantum_olah_kg: string | null; hgl_kg: string | null }[];
};

const angka = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 });
const labelMo = (mo: Mo) => mo.status === 'selesai' ? 'Selesai · OUT terbit'
  : mo.status === 'dibatalkan' ? 'Dibatalkan'
  : mo.status === 'ditolak' ? 'Dikembalikan ke Operasi'
  : mo.current_stage === 'pengadaan' ? 'Diproses di Pengadaan' : 'Draft di Operasi';

/** Detail MO & penerbitan Nomor/Tanggal OUT oleh Pengadaan, versi mobile dari MoPengadaanPanel (web). */
export default function MoDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const user = useAuth().user!;
  const { data, error, loading, muatUlang } = useApi<{ data: Mo }>(`/mo/${id}`);
  const m = data?.data;
  const [form, setForm] = useState({ no_out: '', tanggal_out: hariIni() });
  const [alasan, setAlasan] = useState('');
  const [tm, setTm] = useState<{ no_tm_ada: string; no_tm_gudang: string } | null>(null);
  const [proses, setProses] = useState(false);
  const kunci = useRef(randomUUID());

  if (!m) {
    return <View style={s.layar}>{error ? <Text style={s.error}>{error}</Text> : <ActivityIndicator color={warna.primary} />}</View>;
  }

  const role = user.role.nama_role;
  const bisaTerbitkan = role === 'pengadaan' && m.current_stage === 'pengadaan' && m.status === 'menunggu_review';
  const bisaKelola = role === 'operasi' && (m.status === 'draft' || m.status === 'ditolak');
  const nilaiTm = tm ?? { no_tm_ada: m.no_tm_ada ?? '', no_tm_gudang: m.no_tm_gudang ?? '' };
  const lengkap = !!form.no_out.trim() && /^\d{4}-\d{2}-\d{2}$/.test(form.tanggal_out);

  async function jalankan(aksi: 'terima' | 'tolak' | 'kirim' | 'batal', body: object, judulGagal: string, berhasil: [string, string]) {
    setProses(true);
    try {
      await api(`/mo/${m!.id}/${aksi}`, { method: 'POST', body, idempotencyKey: kunci.current });
      kunci.current = randomUUID();
      setAlasan('');
      setTm(null);
      Alert.alert(...berhasil);
      muatUlang();
    } catch (e) {
      // Kunci idempotensi tidak diganti: tekan lagi saat sinyal pulih tidak memproses ganda.
      Alert.alert(judulGagal, pesanKegagalan(e));
    } finally {
      setProses(false);
    }
  }
  const terbitkan = () => jalankan('terima', { no_out: form.no_out.trim(), tanggal_out: form.tanggal_out }, 'Gagal menerbitkan OUT', ['OUT terbit', `Nomor OUT ${form.no_out.trim()} diterbitkan untuk MO ${m.no_mo}.`]);

  return (
    <ScrollView contentContainerStyle={s.layar} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={loading} onRefresh={muatUlang} />}>
      <Stack.Screen options={{ title: m.no_mo }} />
      <View style={s.kartu}>
        <Text style={s.subjudul}>Pengadaan MO</Text>
        <Text style={s.redup}>
          {m.no_out ? <>Nomor OUT <Text style={s.nilai}>{m.no_out}</Text>, tanggal {m.tanggal_out}.</> : 'Nomor OUT bisa diisi setelah MO disetujui Pengadaan.'}
        </Text>
        <Text style={s.redup}>MO <Text style={s.nilai}>{m.no_mo}</Text> · Makloon {m.makloon?.nama_maklon ?? '—'}</Text>
        <Text style={s.redup}>TM ADA {m.no_tm_ada ?? '—'} · TM Gudang {m.no_tm_gudang ?? '—'}</Text>
        <Text style={[s.badge, { alignSelf: 'flex-start' }, m.status === 'ditolak' && s.badgeBahaya]}>{labelMo(m)}</Text>
        {m.status === 'ditolak' && m.penolakan_terakhir && <Text style={s.error}>Dikembalikan Pengadaan: {m.penolakan_terakhir.catatan}</Text>}
        {m.status === 'dibatalkan' && <Text style={s.redup}>MO ini dibatalkan Operasi. Pengolahannya sudah dilepas dan bisa digabung ke MO lain.</Text>}
      </View>

      <Text style={[s.label, { fontWeight: '700' }]}>BARIS YANG DIGABUNGKAN ({m.anggota.length}) — KETUK UNTUK LIHAT DETAIL</Text>
      {m.anggota.map((a) => (
        <View key={a.id} style={[s.kartu, { gap: 2 }]}>
          <Text style={[s.id, { color: warna.primary, textDecorationLine: 'underline' }]} onPress={() => router.push({ pathname: '/pengolahan-detail', params: { id: String(a.id) } })}>
            {a.no_lhpk ?? a.no_pengolahan}
          </Text>
          <Text style={s.redup}>Gudang {a.gudang ?? '—'}</Text>
          <Text style={s.redup}>Gabah diolah <Text style={s.nilai}>{angka(Number(a.kuantum_olah_kg ?? 0))}</Text> · HGL <Text style={s.nilai}>{angka(Number(a.hgl_kg ?? 0))}</Text></Text>
        </View>
      ))}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {([['TOTAL GABAH DIOLAH', m.total_kuantum_olah_kg], ['TOTAL KUANTUM HGL', m.total_hgl_kg]] as const).map(([label, nilai]) => (
          <View key={label} style={[s.ringkas, { flex: 1 }]}>
            <Text style={[s.label, { fontSize: 11, fontWeight: '700' }]}>{label}</Text>
            <Text style={[s.judul, { fontSize: 19 }]}>{angka(nilai)}</Text>
          </View>
        ))}
      </View>

      {bisaTerbitkan && (
        <View style={s.kartu}>
          <View style={{ gap: 4 }}>
            <Text style={s.label}>Nomor OUT</Text>
            <TextInput style={s.input} value={form.no_out} onChangeText={(v) => setForm({ ...form, no_out: v })} placeholder="OUT/00832/02/2026/ADA08001" autoCapitalize="characters" maxLength={50} accessibilityLabel="Nomor OUT" />
          </View>
          <View style={{ gap: 4 }}>
            <Text style={s.label}>Tanggal OUT</Text>
            <TextInput style={s.input} value={form.tanggal_out} onChangeText={(v) => setForm({ ...form, tanggal_out: v })} placeholder="YYYY-MM-DD" accessibilityLabel="Tanggal OUT" />
          </View>
          <Tombol
            label={proses ? 'Menerbitkan...' : 'Terbitkan OUT'}
            mati={proses || !lengkap}
            onPress={() => Alert.alert('Terbitkan Nomor OUT?', `MO ${m.no_mo} (${m.anggota.length} LHPK) disetujui dengan Nomor OUT ${form.no_out.trim()} tanggal ${form.tanggal_out}. Seluruh data pengolahan di MO ini dikunci.`, [
              { text: 'Batal', style: 'cancel' },
              { text: 'Terbitkan', onPress: () => void terbitkan() },
            ])}
          />
          <TextInput style={s.input} value={alasan} onChangeText={setAlasan} placeholder="Alasan penolakan (min. 5 karakter)" multiline maxLength={500} accessibilityLabel="Alasan penolakan MO" />
          <Tombol
            garis
            bahaya
            label="Tolak MO"
            mati={proses || alasan.trim().length < 5}
            onPress={() => Alert.alert('Kembalikan MO ke Operasi?', `MO ${m.no_mo} dan ${m.anggota.length} pengolahannya kembali ke Operasi untuk diperbaiki.`, [
              { text: 'Batal', style: 'cancel' },
              { text: 'Tolak', style: 'destructive', onPress: () => void jalankan('tolak', { alasan: alasan.trim() }, 'Gagal menolak MO', ['MO dikembalikan', `MO ${m.no_mo} dikembalikan ke Operasi.`]) },
            ])}
          />
        </View>
      )}

      {bisaKelola && (
        <View style={s.kartu}>
          {([['no_tm_ada', 'Nomor TM ADA'], ['no_tm_gudang', 'Nomor TM Gudang']] as const).map(([key, label]) => (
            <View key={key} style={{ gap: 4 }}>
              <Text style={s.label}>{label}</Text>
              <TextInput style={s.input} value={nilaiTm[key]} onChangeText={(v) => setTm({ ...nilaiTm, [key]: v })} autoCapitalize="characters" maxLength={50} accessibilityLabel={label} />
            </View>
          ))}
          <Tombol
            label={proses ? 'Mengirim...' : 'Kirim ulang ke Pengadaan'}
            mati={proses || !nilaiTm.no_tm_ada.trim() || !nilaiTm.no_tm_gudang.trim()}
            onPress={() => void jalankan('kirim', { no_tm_ada: nilaiTm.no_tm_ada.trim(), no_tm_gudang: nilaiTm.no_tm_gudang.trim() }, 'Gagal mengirim ulang', ['MO dikirim', `MO ${m.no_mo} dikirim ulang ke Pengadaan.`])}
          />
          <Tombol
            garis
            bahaya
            label="Batalkan MO"
            mati={proses}
            onPress={() => Alert.alert('Batalkan MO?', `MO ${m.no_mo} dibatalkan dan nomornya tidak bisa dipakai lagi. ${m.anggota.length} pengolahan dilepas dan bisa digabung ke MO baru atau ditolak satu per satu.`, [
              { text: 'Kembali', style: 'cancel' },
              { text: 'Batalkan MO', style: 'destructive', onPress: () => void jalankan('batal', {}, 'Gagal membatalkan MO', ['MO dibatalkan', `MO ${m.no_mo} dibatalkan.`]) },
            ])}
          />
        </View>
      )}
    </ScrollView>
  );
}
