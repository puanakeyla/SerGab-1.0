import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { kg, s, Segmen, STAGE, type Pengolahan } from '@/components/Pengolahan';
import { api, pesanKegagalan } from '@/lib/api';
import { warna } from '@/theme';

/**
 * Rekap Pengolahan versi ponsel, aturannya sama dengan web (RekapPengolahanPage):
 * - baris masuk setelah data tahap pertamanya diterima (GDG: HGL, UBJ: LHPK);
 * - data tahap yang belum diterima tahap berikutnya tampil "—".
 */
type Baris = Pengolahan & { hgl: (Pengolahan['hgl'] & { locked_at?: string | null }) | null; lhpk: (Pengolahan['lhpk'] & { locked_at?: string | null }) | null };

const hgl = (p: Baris) => (p.hgl?.locked_at ? p.hgl : null);
const lhpk = (p: Baris) => (p.lhpk?.locked_at ? p.lhpk : null);
const masukRekap = (p: Baris) => (p.alur === 'GDG' ? !!hgl(p) : !!lhpk(p));
const teks = (v: string | null | undefined) => v || '—';
const persen = (v: string | null | undefined) => (v ? `${v}%` : '—');

function labelStatus(p: Baris) {
  if (p.status === 'selesai') return 'Selesai';
  const tahap = STAGE[p.current_stage] ?? p.current_stage;
  return p.status === 'ditolak' ? `Ditolak · ${tahap}` : `Tahap ${tahap}`;
}

function rincian(p: Baris): [string, string][] {
  const h = hgl(p);
  const l = lhpk(p);
  return [
    ['Gudang', teks(p.gudang?.nama_gudang)],
    ['Tgl masuk gudang', teks(h?.tanggal_terima)],
    ['Kuantum HGL', kg(h?.hgl_kg)],
    ['Estimasi gabah', kg(h?.estimasi_gabah_kg)],
    ['Supir / Plat', `${teks(h?.supir)} / ${teks(h?.plat_mobil)}`],
    ['No. / Tgl LHPK', `${teks(l?.no_lhpk)} / ${teks(l?.tanggal_lhpk)}`],
    ['Kuantum olah', kg(l?.kuantum_olah_kg)],
    ['KA1 / KA2 / KA3', `${persen(l?.ka1)} / ${persen(l?.ka2)} / ${persen(l?.ka3)}`],
    ['Broken / Menir / Katul', `${kg(l?.broken_kg)} / ${kg(l?.menir_kg)} / ${kg(l?.katul_kg)}`],
    ['Rendemen', h && l && p.rendemen !== null ? `${p.rendemen}%` : '—'],
    ['No. MO', teks(p.no_mo)],
    ['No. / Tgl OUT', `${teks(p.no_out)} / ${teks(p.tanggal_out)}`],
  ];
}

const totalHgl = (rows: Baris[]) => rows.reduce((n, p) => n + Number(hgl(p)?.hgl_kg ?? 0), 0);

function urut(a: Baris, b: Baris) {
  if (a.alur !== b.alur) return a.alur === 'GDG' ? -1 : 1;
  return (hgl(b)?.tanggal_terima ?? '').localeCompare(hgl(a)?.tanggal_terima ?? '') || b.id - a.id;
}

/** ponytail: memuat seluruh pengolahan per 100 seperti web; ganti ke endpoint rekap berpaginasi kalau datanya ribuan. */
async function ambilSemua(): Promise<Baris[]> {
  const hasil: Baris[] = [];
  for (let page = 1; ; page += 1) {
    const res = await api<{ data: Baris[]; meta: { last_page: number } }>(`/pengolahan-gabah?per_page=100&page=${page}`);
    hasil.push(...res.data);
    if (page >= res.meta.last_page) return hasil;
  }
}

export default function RekapPengolahan() {
  const [semua, setSemua] = useState<Baris[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [alur, setAlur] = useState<'semua' | 'GDG' | 'UBJ'>('semua');
  const [cari, setCari] = useState('');

  const muat = useCallback(async () => {
    setLoading(true);
    try {
      setSemua((await ambilSemua()).filter(masukRekap).sort(urut));
      setError(null);
    } catch (e) {
      setError(pesanKegagalan(e));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void muat(); }, [muat]);

  const rekap = semua ?? [];
  const gdg = rekap.filter((p) => p.alur === 'GDG');
  const ubj = rekap.filter((p) => p.alur === 'UBJ');
  const q = cari.trim().toLowerCase();
  const rows = rekap.filter((p) =>
    (alur === 'semua' || p.alur === alur)
    && (!q || [p.no_pengolahan, p.makloon?.nama_maklon, labelStatus(p), ...rincian(p).map(([, v]) => v)].some((v) => v?.toLowerCase().includes(q))));

  return (
    <ScrollView contentContainerStyle={s.layar} refreshControl={<RefreshControl refreshing={loading} onRefresh={muat} />}>
      <View style={s.kartu}>
        <Text style={s.eyebrow}>REKAP</Text>
        <Text style={s.judul}>Rekap Pengolahan</Text>
        <Text style={s.redup}>GDG dan UBJ. Baris masuk rekap setelah data tahap pertamanya diterima; data tahap yang belum diterima tampil “—”.</Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {([['Total GDG', String(gdg.length)], ['Total UBJ', String(ubj.length)], ['Total beras HGL', kg(String(totalHgl(rekap)))]] as const).map(([label, nilai]) => (
          <View key={label} style={[s.kartu, { flexBasis: '47%', flexGrow: 1, gap: 2 }]}>
            <Text style={s.label}>{label}</Text>
            <Text style={{ fontSize: 20, fontWeight: '700', color: warna.primary }}>{nilai}</Text>
          </View>
        ))}
      </View>
      {error && <Text style={s.error}>{error}</Text>}

      <Segmen nilai={alur} opsi={['semua', 'GDG', 'UBJ']} pilih={setAlur} />
      <TextInput style={s.input} value={cari} onChangeText={setCari} placeholder="Cari ID, makloon, gudang, No. LHPK/MO/OUT" accessibilityLabel="Cari rekap pengolahan" />

      {loading && !semua && <ActivityIndicator color={warna.primary} />}
      {rows.map((p) => (
        <Pressable key={p.id} style={s.kartu} onPress={() => router.push({ pathname: '/pengolahan-detail', params: { id: String(p.id) } })} accessibilityRole="button">
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Text style={[s.id, { flexShrink: 1 }]}>{p.no_pengolahan}</Text>
            <Text style={s.badge}>{p.alur}</Text>
          </View>
          <Text style={[s.redup, p.status === 'ditolak' && { color: warna.danger }]}>{p.makloon?.nama_maklon ?? 'Makloon belum diisi'} · {labelStatus(p)}</Text>
          <View style={s.ringkas}>
            {rincian(p).map(([label, nilai]) => (
              <View key={label} style={s.ringkasBaris}>
                <Text style={s.label}>{label}</Text>
                <Text style={s.nilai}>{nilai}</Text>
              </View>
            ))}
          </View>
        </Pressable>
      ))}
      {!loading && !error && rows.length === 0 && (
        <Text style={s.redup}>{rekap.length === 0 ? 'Belum ada pengolahan di rekap. Baris muncul setelah data tahap pertamanya diterima.' : 'Tidak ada baris yang cocok.'}</Text>
      )}
    </ScrollView>
  );
}
