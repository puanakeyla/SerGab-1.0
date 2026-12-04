import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { kg, s, Segmen, Tombol } from '@/components/Pengolahan';
import { STAGE_LABEL } from '@/lib/peran';
import { useApi } from '@/lib/useApi';
import { warna } from '@/theme';

/**
 * Rekap Sergab versi ponsel: kartu per transaksi, sumber sama dengan web (GET /transaksi/rekap).
 * Server sudah menyaring baris terkunci & kolom per role (FieldVisibility), jadi field yang
 * tidak dikirim cukup tidak ditampilkan.
 */
type Blok = { status?: string | null; [k: string]: string | number | null | undefined } | null;
type Baris = {
  id_transaksi: string;
  skema: 'TJP' | 'MPP';
  current_stage: string;
  status_keseluruhan: string;
  nama_maklon: string | null;
  data_jemput_pangan: Blok;
  data_makloon_mpp: Blok;
  data_makloon_tjp: Blok;
  data_makloon_terima: Blok;
  data_ub_jastasma: Blok;
  data_pengadaan: {
    no_po: string;
    no_spp: string | null;
    po_detail?: { transaksi_id: string; no_in: string | null }[];
    data_keuangan?: { status_bayar: 'belum' | 'dibayarkan' } | null;
  } | null;
};
type Halaman = { data: Baris[]; meta: { current_page: number; last_page: number; from: number | null; to: number | null; total: number } };

const PER_HALAMAN = 50;
const teks = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v));
const tgl = (v: unknown) => (v ? new Date(String(v)).toLocaleDateString('id-ID') : '—');
const persen = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : `${v}%`);

/** Baris info yang sudah diterima tahapnya. Kolom tahap yang tidak dikirim server dilewati. */
function rincian(r: Baris): [string, string][] {
  const jp = r.data_jemput_pangan;
  const mk = r.skema === 'MPP' ? r.data_makloon_mpp : r.data_makloon_tjp;
  const ub = r.data_ub_jastasma;
  const po = r.data_pengadaan;
  const baris: [string, string][] = [];
  const pemasok = jp ?? r.data_makloon_mpp;
  if (pemasok) {
    baris.push(['Pemasok', teks(pemasok.nama_poktan_gapoktan ?? pemasok.id_pemasok)]);
    baris.push(['Asal', [pemasok.kecamatan, pemasok.kabupaten].filter(Boolean).join(', ') || '—']);
    baris.push(['Supir / Plat', `${teks(pemasok.supir)} / ${teks(pemasok.plat_mobil)}`]);
  }
  if (jp) baris.push(['JP · Kirim', `${tgl(jp.tanggal_kirim)} · ${kg(jp.kuantum as string | null)}`]);
  if (mk) baris.push(['Makloon · Bongkar', `${tgl(mk.tanggal_bongkar)} · ${kg((mk.kuantum_bongkar ?? mk.kuantum) as string | null)}`]);
  if (r.data_makloon_terima) baris.push(['Makloon Terima', kg(r.data_makloon_terima.kuantum_bongkar as string | null)]);
  if (ub) baris.push(['UB · KA1 / KA2 / KA3', `${persen(ub.ka1)} / ${persen(ub.ka2)} / ${persen(ub.ka3)}`]);
  if (ub) baris.push(['UB · Hampa / Butir hijau', `${persen(ub.hampa)} / ${persen(ub.butir_hijau)}`]);
  if (po) {
    const noIn = po.po_detail?.find((d) => d.transaksi_id === r.id_transaksi)?.no_in;
    baris.push(['No. PO / No. IN', `${po.no_po} / ${teks(noIn)}`]);
    if (po.no_spp) baris.push(['No. SPP', po.no_spp]);
    if (po.data_keuangan) baris.push(['Pembayaran', po.data_keuangan.status_bayar === 'dibayarkan' ? 'Dibayarkan' : 'Belum dibayar']);
  }
  return baris;
}

export default function RekapSergab() {
  const [page, setPage] = useState(1);
  const [cari, setCari] = useState('');
  const [skema, setSkema] = useState<'semua' | 'TJP' | 'MPP'>('semua');
  const daftar = useApi<Halaman>(`/transaksi/rekap?page=${page}&per_page=${PER_HALAMAN}`);
  const meta = daftar.data?.meta;
  const q = cari.trim().toLowerCase();
  // ponytail: cari & filter skema hanya di halaman yang sedang dimuat; endpoint rekap belum punya parameter q/skema.
  const rows = (daftar.data?.data ?? []).filter((r) =>
    (skema === 'semua' || r.skema === skema)
    && (!q || [r.id_transaksi, r.nama_maklon, ...rincian(r).map(([, v]) => v)].some((v) => v?.toLowerCase().includes(q))));

  return (
    <ScrollView contentContainerStyle={s.layar} refreshControl={<RefreshControl refreshing={daftar.loading} onRefresh={daftar.muatUlang} />}>
      <View style={s.kartu}>
        <Text style={s.eyebrow}>REKAP</Text>
        <Text style={s.judul}>Rekap Sergab</Text>
        <Text style={s.redup}>Transaksi Serap Gabah yang datanya sudah diterima tahap berikutnya. Ketuk kartu untuk membuka detail.</Text>
        {meta && <Text style={s.badge}>{meta.total} transaksi</Text>}
      </View>
      {daftar.error && <Text style={s.error}>{daftar.error}</Text>}

      <Segmen nilai={skema} opsi={['semua', 'TJP', 'MPP']} pilih={setSkema} />
      <TextInput style={s.input} value={cari} onChangeText={setCari} placeholder="Cari ID, makloon, pemasok, No. PO" accessibilityLabel="Cari rekap" />

      {daftar.loading && !daftar.data && <ActivityIndicator color={warna.primary} />}
      {rows.map((r) => (
        <Pressable key={r.id_transaksi} style={s.kartu} onPress={() => router.push({ pathname: '/detail', params: { id: r.id_transaksi } })} accessibilityRole="button">
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Text style={[s.id, { flexShrink: 1 }]}>{r.id_transaksi}</Text>
            <Text style={s.badge}>{r.skema}</Text>
          </View>
          <Text style={s.redup}>{r.nama_maklon ?? 'Makloon belum diisi'} · {r.status_keseluruhan === 'selesai' ? 'Selesai' : `Di ${STAGE_LABEL[r.current_stage] ?? r.current_stage}`}</Text>
          <View style={s.ringkas}>
            {rincian(r).map(([label, nilai]) => (
              <View key={label} style={s.ringkasBaris}>
                <Text style={s.label}>{label}</Text>
                <Text style={s.nilai}>{nilai}</Text>
              </View>
            ))}
          </View>
        </Pressable>
      ))}
      {!daftar.loading && !daftar.error && rows.length === 0 && (
        <Text style={s.redup}>{meta?.total ? 'Tidak ada transaksi yang cocok di halaman ini.' : 'Belum ada transaksi di rekap.'}</Text>
      )}

      {meta && meta.last_page > 1 && (
        <View style={{ gap: 8 }}>
          <Text style={s.redup}>Menampilkan {meta.from ?? 0}-{meta.to ?? 0} dari {meta.total} · Halaman {meta.current_page}/{meta.last_page}</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Tombol garis label="Sebelumnya" mati={page <= 1} onPress={() => setPage((n) => n - 1)} /></View>
            <View style={{ flex: 1 }}><Tombol garis label="Berikutnya" mati={page >= meta.last_page} onPress={() => setPage((n) => n + 1)} /></View>
          </View>
        </View>
      )}
    </ScrollView>
  );
}
