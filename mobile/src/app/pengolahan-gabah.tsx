import { randomUUID } from 'expo-crypto';
import { router, Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { kg, Pilihan, s, STAGE, Tombol, type Pengolahan } from '@/components/Pengolahan';
import { api, pesanKegagalan } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { KERJAAN_LABEL, KERJAAN_URUT, type KerjaanId } from '@/lib/peran';
import { useApi } from '@/lib/useApi';
import { warna } from '@/theme';

type Gudang = { id: number; kode_gudang: string; nama_gudang: string };
type Daftar = {
  data: Pengolahan[];
  meta: { current_page: number; last_page: number; from: number | null; to: number | null; total: number };
  hitung: Record<'semua' | KerjaanId, number>;
};
type Grup = { nama: string; rows: Pengolahan[]; gdg: number; ubj: number };

const PER_HALAMAN = 25;
const TANPA_MAKLOON = 'Makloon belum diisi';

/** Baris satu halaman dikelompokkan per Makloon, sama dengan web. */
function grupMakloon(rows: Pengolahan[]): Grup[] {
  const map = new Map<string, Grup>();
  for (const p of rows) {
    const nama = p.makloon?.nama_maklon ?? TANPA_MAKLOON;
    const g = map.get(nama) ?? { nama, rows: [], gdg: 0, ubj: 0 };
    g.rows.push(p);
    if (p.alur === 'GDG') g.gdg += 1;
    else g.ubj += 1;
    map.set(nama, g);
  }
  return [...map.values()].sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
}

function statusBaris(p: Pengolahan) {
  if (p.kerjaan) return KERJAAN_LABEL[p.kerjaan];
  if (p.status === 'selesai') return `Selesai · ${p.no_out}`;
  return `${p.status === 'ditolak' ? 'Dikembalikan ke' : p.status === 'draft' ? 'Draft di' : 'Di'} ${STAGE[p.current_stage] ?? p.current_stage}`;
}

const bukaDetail = (id: number) => router.push({ pathname: '/pengolahan-detail', params: { id: String(id) } });

/** Daftar pengolahan + buat baru. Pengisian, Terima/Tolak dilakukan di layar detail (sama dengan web). */
export default function PengolahanGabahPage() {
  const role = useAuth().user!.role.nama_role;
  const bisaBuat = role === 'gudang' || role === 'ub_jastasma';
  const [alur, setAlur] = useState<'semua' | 'GDG' | 'UBJ'>('semua');
  const [giliran, setGiliran] = useState(true);
  const [kerjaan, setKerjaan] = useState<'semua' | KerjaanId>('semua');
  const [cariInput, setCariInput] = useState('');
  const [cari, setCari] = useState('');
  const [page, setPage] = useState(1);
  const [terbuka, setTerbuka] = useState<Set<string>>(new Set());
  useEffect(() => {
    const t = setTimeout(() => { setCari(cariInput.trim()); setPage(1); }, 400);
    return () => clearTimeout(t);
  }, [cariInput]);
  const params = new URLSearchParams({ page: String(page), per_page: String(PER_HALAMAN) });
  if (alur !== 'semua') params.set('alur', alur);
  if (giliran) params.set('giliran', '1');
  if (kerjaan !== 'semua') params.set('kerjaan', kerjaan);
  if (cari) params.set('q', cari);
  const daftar = useApi<Daftar>(`/pengolahan-gabah?${params}`);
  const hitung = daftar.data?.hitung;
  const meta = daftar.data?.meta;
  const grup = grupMakloon(daftar.data?.data ?? []);
  const ubah = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };
  const toggle = (nama: string) => setTerbuka((lama) => {
    const baru = new Set(lama);
    if (baru.has(nama)) baru.delete(nama);
    else baru.add(nama);
    return baru;
  });
  const gudangOptions = useApi<{ data: Gudang[] }>(bisaBuat ? '/gudang-options' : null);
  const [gudangId, setGudangId] = useState('');
  const [membuat, setMembuat] = useState(false);
  const kunci = useRef(randomUUID());
  const gudang = gudangOptions.data?.data.find((g) => String(g.id) === gudangId);

  /** Pola TJP/MPP: pilih gudang → nomor terbit (draft) → langsung ke detail untuk mengisi data. */
  function buat() {
    if (!gudang) return;
    Alert.alert(`Buat pengolahan ${role === 'gudang' ? 'GDG' : 'UBJ'} baru?`, `Gudang ${gudang.nama_gudang}. Nomor pengolahan langsung diterbitkan, lalu isi datanya di halaman detail.`, [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Buat',
        onPress: async () => {
          setMembuat(true);
          try {
            const res = await api<{ data: Pengolahan }>('/pengolahan-gabah', { method: 'POST', body: { gudang_id: gudang.id }, idempotencyKey: kunci.current });
            kunci.current = randomUUID();
            void daftar.muatUlang();
            bukaDetail(res.data.id);
          } catch (e) {
            Alert.alert('Gagal membuat pengolahan', pesanKegagalan(e));
          } finally {
            setMembuat(false);
          }
        },
      },
    ]);
  }

  return (
    <ScrollView contentContainerStyle={s.layar} refreshControl={<RefreshControl refreshing={daftar.loading} onRefresh={daftar.muatUlang} />}>
      <Stack.Screen options={{ title: 'Pengolahan Gabah' }} />
      <View style={s.kartu}>
        <Text style={s.judul}>Alur Pengolahan</Text>
        <Text style={s.redup}>Rantai hasil olah: Gudang, UB Jastasma, Operasi, lalu Pengadaan menerbitkan Nomor OUT.</Text>
      </View>
      {daftar.error && <Text style={s.error}>{daftar.error}</Text>}

      {bisaBuat && (
        <View style={s.kartu}>
          <Text style={s.subjudul}>Buat pengolahan {role === 'gudang' ? 'GDG' : 'UBJ'}</Text>
          <Text style={s.redup}>Pilih gudang. Nomor langsung terbit, lalu Anda diarahkan ke halaman detail untuk mengisi data {role === 'gudang' ? 'Gudang' : 'UB Jastasma'}.</Text>
          <Pilihan
            label="Gudang"
            nilai={gudangId}
            opsi={(gudangOptions.data?.data ?? []).map((g) => ({ id: String(g.id), label: `${g.kode_gudang} · ${g.nama_gudang}` }))}
            pilih={setGudangId}
          />
          <Tombol label={membuat ? 'Membuat...' : '+ Buat pengolahan'} mati={membuat || !gudang} onPress={buat} />
        </View>
      )}

      <View style={gaya.segmen} accessibilityRole="tablist">
        {(['semua', 'GDG', 'UBJ'] as const).map((item) => (
          <Pressable key={item} style={[gaya.segmenItem, alur === item && gaya.segmenAktif]} onPress={() => ubah(setAlur)(item)} accessibilityRole="tab" accessibilityState={{ selected: alur === item }}>
            <Text style={[gaya.segmenTeks, alur === item && { color: warna.primary }]}>{item === 'semua' ? 'Semua' : item}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={s.label}>Hanya giliran saya</Text>
        <Switch value={giliran} onValueChange={ubah(setGiliran)} accessibilityLabel="Hanya giliran saya" />
      </View>
      <TextInput style={s.input} value={cariInput} onChangeText={setCariInput} placeholder="Cari ID, makloon, No. LHPK" accessibilityLabel="Cari pengolahan" />

      {/* Angka chip dari server (seluruh hasil filter). Chip kosong disembunyikan kecuali yang aktif. */}
      <View style={gaya.chips}>
        <Chip label="Semua" jumlah={hitung?.semua ?? 0} aktif={kerjaan === 'semua'} onPress={() => ubah(setKerjaan)('semua')} />
        {KERJAAN_URUT.filter((k) => (hitung?.[k] ?? 0) > 0 || kerjaan === k).map((k) => (
          <Chip key={k} label={KERJAAN_LABEL[k]} jumlah={hitung?.[k] ?? 0} aktif={kerjaan === k} onPress={() => ubah(setKerjaan)(k)} />
        ))}
      </View>

      {daftar.loading && !daftar.data && <ActivityIndicator color={warna.primary} />}
      {grup.map((g) => {
        const buka = terbuka.has(g.nama);
        return (
          <View key={g.nama} style={[s.kartu, { gap: 0, padding: 0, overflow: 'hidden' }]}>
            <Pressable style={gaya.grupKepala} onPress={() => toggle(g.nama)} accessibilityRole="button" accessibilityState={{ expanded: buka }}>
              <Text style={[gaya.inisial, buka && gaya.inisialAktif]}>{g.nama === TANPA_MAKLOON ? '—' : inisialMakloon(g.nama)}</Text>
              <Text style={[s.nilai, { flex: 1 }]} numberOfLines={1}>{g.nama}</Text>
              {g.gdg > 0 && <Text style={gaya.gdg}>{g.gdg} GDG</Text>}
              {g.ubj > 0 && <Text style={gaya.ubj}>{g.ubj} UBJ</Text>}
              <Text style={{ color: warna.teksRedup }}>{buka ? '▾' : '▸'}</Text>
            </Pressable>
            {buka && g.rows.map((p) => (
              <Pressable key={p.id} style={gaya.baris} onPress={() => bukaDetail(p.id)} accessibilityRole="button">
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={[s.id, { flexShrink: 1 }]}>{p.no_pengolahan}</Text>
                  <Text style={p.alur === 'GDG' ? gaya.gdg : gaya.ubj}>{p.alur}</Text>
                </View>
                <Text style={[s.badge, { alignSelf: 'flex-start' }, (p.kerjaan === 'ditolak' || (!p.kerjaan && p.status === 'ditolak')) && s.badgeBahaya, p.kerjaan === 'periksa' && gaya.badgePeriksa]}>{statusBaris(p)}</Text>
                <Text style={s.redup}>{p.gudang?.nama_gudang ?? 'Gudang'} · LHPK {p.lhpk?.no_lhpk ?? '—'} · HGL {kg(p.hgl?.hgl_kg)}</Text>
                <Text style={{ color: warna.primary, fontWeight: '600' }}>{p.kerjaan ? 'Buka & kerjakan →' : 'Lihat detail →'}</Text>
              </Pressable>
            ))}
          </View>
        );
      })}
      {!daftar.loading && !daftar.error && grup.length === 0 && (
        <Text style={s.redup}>{giliran ? 'Tidak ada pengolahan yang menunggu Anda untuk filter ini.' : 'Tidak ada pengolahan untuk filter ini.'}</Text>
      )}

      {meta && meta.total > 0 && (
        <View style={{ gap: 8 }}>
          <Text style={s.redup}>Menampilkan {meta.from ?? 0}-{meta.to ?? 0} dari {meta.total} · Halaman {meta.current_page}/{meta.last_page}</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Tombol garis label="Sebelumnya" mati={page <= 1} onPress={() => setPage((n) => Math.max(1, n - 1))} /></View>
            <View style={{ flex: 1 }}><Tombol garis label="Berikutnya" mati={page >= meta.last_page} onPress={() => setPage((n) => n + 1)} /></View>
          </View>
        </View>
      )}
    </ScrollView>
  );
}

// Inisial 2 huruf nama makloon (sama dengan web): "PT. Jaya Manunggal" -> "PJ".
function inisialMakloon(nama: string) {
  const kata = nama.replace(/^makloon\s+/i, '').trim().split(/\s+/).filter(Boolean);
  return ((kata[0]?.[0] ?? '') + (kata[1]?.[0] ?? kata[0]?.[1] ?? '') || nama.slice(0, 2)).toUpperCase();
}

function Chip({ label, jumlah, aktif, onPress }: { label: string; jumlah: number; aktif: boolean; onPress: () => void }) {
  return (
    <Pressable style={[gaya.chip, aktif && gaya.chipAktif]} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: aktif }}>
      <Text style={[gaya.chipTeks, aktif && { color: '#fff' }]}>{label} <Text style={{ fontSize: 11 }}>{jumlah}</Text></Text>
    </Pressable>
  );
}

const gaya = {
  segmen: { flexDirection: 'row' as const, backgroundColor: warna.primaryTint, borderRadius: 10, padding: 4, alignSelf: 'flex-start' as const },
  segmenItem: { paddingVertical: 8, paddingHorizontal: 16, borderRadius: 8 },
  segmenAktif: { backgroundColor: '#fff' },
  segmenTeks: { fontWeight: '600' as const, fontSize: 13, color: warna.teksRedup },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 6 },
  chip: { borderWidth: 1, borderColor: warna.garis, backgroundColor: '#fff', borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12 },
  chipAktif: { backgroundColor: warna.primary, borderColor: warna.primary },
  chipTeks: { color: warna.teks, fontSize: 13, fontWeight: '600' as const },
  grupKepala: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, padding: 12 },
  inisial: { width: 34, height: 34, borderRadius: 8, backgroundColor: warna.primaryTint, color: warna.primary, textAlign: 'center' as const, lineHeight: 34, fontWeight: '700' as const, fontSize: 12, overflow: 'hidden' as const },
  inisialAktif: { backgroundColor: warna.primary, color: '#fff' },
  gdg: { backgroundColor: warna.primaryTint, color: warna.primary, fontSize: 12, fontWeight: '600' as const, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, overflow: 'hidden' as const },
  ubj: { backgroundColor: '#FBF3E2', color: '#B08A2E', fontSize: 12, fontWeight: '600' as const, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, overflow: 'hidden' as const },
  badgePeriksa: { backgroundColor: '#FBF3E2', color: '#8A6A1E' },
  baris: { gap: 4, borderTopWidth: 1, borderTopColor: warna.garis, padding: 12, backgroundColor: '#f8f9fc' },
};
