// Bagian bersama layar Pengolahan Gabah (daftar & detail). Label, urutan field, dan isi
// ringkasan sama dengan web (frontend/src/components/PengolahanFields.tsx).
import { randomUUID } from 'expo-crypto';
import { File } from 'expo-file-system';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { api } from '@/lib/api';
import type { KerjaanId } from '@/lib/peran';
import { warna } from '@/theme';

export type Fields = Record<string, string>;
type Foto = { url: string };
export type Pengolahan = {
  id: number;
  no_pengolahan: string;
  alur: 'GDG' | 'UBJ';
  current_stage: string;
  status: string;
  makloon: { id: number; nama_maklon: string } | null;
  gudang: { id: number; kode_gudang: string; nama_gudang: string } | null;
  rendemen: number | null;
  hgl: { tanggal_terima: string; hgl_kg: string; estimasi_gabah_kg: string | null; plat_mobil: string | null; supir: string | null; foto: Foto[] } | null;
  lhpk: { no_lhpk: string; tanggal_lhpk: string; kuantum_olah_kg: string; ka1: string | null; ka2: string | null; ka3: string | null; broken_kg: string | null; menir_kg: string | null; katul_kg: string | null; foto: Foto[] } | null;
  penolakan_terakhir: { tahap: string; catatan: string; ditolak_oleh: { username: string } } | null;
  riwayat_penolakan: { tahap: string; catatan: string; ditolak_oleh: string | null; ditolak_pada: string }[];
  mo_id: number | null;
  no_mo: string | null;
  no_out: string | null;
  tanggal_out: string | null;
  /** Dihitung backend, urut sesuai alur: diterima / menunggu_review / diproses / ditolak / belum. */
  tahapan: { tahap: string; status: string; terkunci_pada: string | null }[];
  aksi_tersedia: string[];
  /** Antrean kerja role yang login (backend PengolahanStageService::kerjaan); null = bukan gilirannya. */
  kerjaan: KerjaanId | null;
};

export const STAGE: Record<string, string> = { gudang: 'Gudang', ub_jastasma: 'UB Jastasma', operasi: 'Operasi', pengadaan: 'Pengadaan', selesai: 'Selesai' };

export const HGL_FIELDS = [
  ['tanggal_terima', 'Tanggal masuk (YYYY-MM-DD)', 'text'],
  ['hgl_kg', 'Kuantum HGL (kg)', 'number'],
  ['estimasi_gabah_kg', 'Estimasi gabah (kg)', 'number'],
  ['plat_mobil', 'Plat mobil', 'text'],
  ['supir', 'Supir', 'text'],
] as const;
export const HGL_WAJIB = ['tanggal_terima', 'hgl_kg', 'estimasi_gabah_kg', 'plat_mobil', 'supir'];
export const LHPK_FIELDS = [
  ['no_lhpk', 'Nomor LHPK', 'text'],
  ['tanggal_lhpk', 'Tanggal LHPK (YYYY-MM-DD)', 'text'],
  ['kuantum_olah_kg', 'Kuantum gabah yang sudah diolah (kg)', 'number'],
  ['broken_kg', 'Broken (kg)', 'number'],
  ['menir_kg', 'Menir (kg)', 'number'],
  ['katul_kg', 'Katul (kg)', 'number'],
  ['ka1', 'KA1 (%)', 'number'],
  ['ka2', 'KA2 (%)', 'number'],
  ['ka3', 'KA3 (%)', 'number'],
] as const;
export const LHPK_WAJIB = ['no_lhpk', 'tanggal_lhpk', 'kuantum_olah_kg'];

export const kg = (v: string | null | undefined) => (v ? `${Number(v).toLocaleString('id-ID', { maximumFractionDigits: 2 })} kg` : '—');
/** Rendemen = HGL / kuantum olah × 100, sama dengan backend & web (hitungRendemen). */
export function hitungRendemen(hglKg: string | null | undefined, olahKg: string | null | undefined) {
  const hgl = Number(hglKg), olah = Number(olahKg);
  return hglKg && olah > 0 ? `${(Math.round((hgl / olah) * 10000) / 100).toLocaleString('id-ID')}%` : '—';
}
export const hariIni = () => new Date().toISOString().slice(0, 10);
export const tanggalJam = (v: string | null) => (v ? new Date(v).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '');

/** Isian awal form dari data tersimpan (perbaikan setelah ditolak) + Makloon tahap pertama. */
export function isianAwal(p: Pengolahan, jenis: 'hgl' | 'lhpk'): Fields {
  const makloon = { makloon_user_id: p.makloon ? String(p.makloon.id) : '' };
  if (jenis === 'hgl') {
    const h = p.hgl;
    return { ...makloon, tanggal_terima: h?.tanggal_terima ?? '', hgl_kg: h?.hgl_kg ?? '', estimasi_gabah_kg: h?.estimasi_gabah_kg ?? '', plat_mobil: h?.plat_mobil ?? '', supir: h?.supir ?? '' };
  }
  const l = p.lhpk;
  return { ...makloon, no_lhpk: l?.no_lhpk ?? '', tanggal_lhpk: l?.tanggal_lhpk ?? '', kuantum_olah_kg: l?.kuantum_olah_kg ?? '', ka1: l?.ka1 ?? '', ka2: l?.ka2 ?? '', ka3: l?.ka3 ?? '', broken_kg: l?.broken_kg ?? '', menir_kg: l?.menir_kg ?? '', katul_kg: l?.katul_kg ?? '' };
}

/** Body request: angka sebagai number, kosong sebagai null. */
export function bodyTahap(jenis: 'hgl' | 'lhpk', v: Fields) {
  const angka = (keys: string[]) => Object.fromEntries(keys.map((k) => [k, v[k] === '' || v[k] == null ? null : Number(v[k])]));
  const { makloon_user_id: _, ...isi } = v;
  return jenis === 'hgl'
    ? { ...isi, hgl_kg: Number(v.hgl_kg), estimasi_gabah_kg: Number(v.estimasi_gabah_kg) }
    : { ...isi, kuantum_olah_kg: Number(v.kuantum_olah_kg), ...angka(['ka1', 'ka2', 'ka3', 'broken_kg', 'menir_kg', 'katul_kg']) };
}

export async function unggahFoto(id: number, jenis: string, uri: string) {
  const form = new FormData();
  form.append('jenis_foto', jenis);
  form.append('foto', { uri, name: `${jenis}.jpg`, type: 'image/jpeg' } as unknown as Blob);
  await api(`/pengolahan-gabah/${id}/foto`, { method: 'POST', body: form, idempotencyKey: randomUUID() });
}

/** Keterangan tiap tahap; tahap 1 & 2 bergantung alur. Sama dengan web. */
export function keterangan(tahap: string, alur: 'GDG' | 'UBJ') {
  if (tahap === 'gudang') return alur === 'GDG' ? 'Input makloon, data masuk gudang, nota timbang.' : 'Mencocokkan data LHPK, lalu input data masuk gudang & nota timbang.';
  if (tahap === 'ub_jastasma') return alur === 'GDG' ? 'Mencocokkan data gudang, lalu input LHPK.' : 'Input makloon dan LHPK.';
  if (tahap === 'operasi') return 'Memeriksa data HGL & LHPK, lalu menggabungkan LHPK ke MO untuk Pengadaan.';
  return 'Review MO dan penerbitan Nomor OUT.';
}

export function labelStatus(status: string, tahap: string, p: Pengolahan) {
  if (status === 'diterima') return tahap === 'pengadaan' ? 'Selesai' : tahap === 'operasi' ? 'Diteruskan ke Pengadaan' : 'Diterima';
  if (status === 'menunggu_review') return 'Menunggu diperiksa';
  if (status === 'diproses') return p.status === 'draft' ? 'Draft · belum dikirim' : `Diproses di ${STAGE[tahap]}`;
  if (status === 'ditolak') return p.penolakan_terakhir ? `Dikembalikan oleh ${STAGE[p.penolakan_terakhir.tahap] ?? p.penolakan_terakhir.tahap}` : 'Dikembalikan';
  return 'Belum sampai';
}

function Ringkas({ baris, foto, fotoKosong }: { baris: [string, string][]; foto?: Foto; fotoKosong: string }) {
  return <View style={s.ringkas}>
    {baris.map(([label, nilai]) => <View key={label} style={s.ringkasBaris}>
      <Text style={s.label}>{label}</Text>
      <Text style={s.nilai}>{nilai}</Text>
    </View>)}
    <Text style={[s.label, { marginTop: 4 }]}>FOTO TERSIMPAN</Text>
    {foto
      ? <Image source={{ uri: foto.url }} style={s.pratinjau} resizeMode="contain" accessibilityLabel="Foto dokumen tersimpan" />
      : <Text style={s.redup}>{fotoKosong}</Text>}
  </View>;
}

export function HglRingkas({ p }: { p: Pengolahan }) {
  const h = p.hgl;
  if (!h) return null;
  return <Ringkas
    baris={[
      ['Makloon', p.makloon?.nama_maklon ?? '—'],
      ['Gudang', p.gudang?.nama_gudang ?? '—'],
      ['Tanggal masuk', h.tanggal_terima],
      ['Kuantum HGL', kg(h.hgl_kg)],
      ['Estimasi gabah', kg(h.estimasi_gabah_kg)],
      ['Plat mobil', h.plat_mobil ?? '—'],
      ['Supir', h.supir ?? '—'],
    ]}
    foto={h.foto[0]}
    fotoKosong="Foto Nota Timbang belum diunggah."
  />;
}

export function LhpkRingkas({ p }: { p: Pengolahan }) {
  const l = p.lhpk;
  if (!l) return null;
  const persen = (v: string | null) => (v ? `${v}%` : '—');
  return <Ringkas
    baris={[
      ['Nomor LHPK', l.no_lhpk],
      ['Tanggal LHPK', l.tanggal_lhpk],
      ['Kuantum gabah diolah', kg(l.kuantum_olah_kg)],
      ['Rendemen', p.rendemen === null ? '—' : `${p.rendemen}%`],
      ['KA1 / KA2 / KA3', `${persen(l.ka1)} / ${persen(l.ka2)} / ${persen(l.ka3)}`],
      ['Broken / Menir / Katul', `${kg(l.broken_kg)} / ${kg(l.menir_kg)} / ${kg(l.katul_kg)}`],
    ]}
    foto={l.foto[0]}
    fotoKosong="Foto LHPK belum diunggah."
  />;
}

export function IsianForm({ fields, values, change }: { fields: readonly (readonly [string, string, string])[]; values: Fields; change: (key: string, value: string) => void }) {
  return <View style={{ gap: 8 }}>{fields.map(([key, label, type]) => <View key={key} style={{ gap: 4 }}>
    <Text style={s.label}>{label}</Text>
    <TextInput style={s.input} value={values[key] ?? ''} onChangeText={(value) => change(key, value)} keyboardType={type === 'number' ? 'decimal-pad' : 'default'} autoCapitalize={key === 'plat_mobil' ? 'characters' : 'sentences'} accessibilityLabel={label} />
  </View>)}</View>;
}

export function Pilihan({ label, nilai, opsi, pilih }: { label: string; nilai: string; opsi: { id: string; label: string }[]; pilih: (value: string) => void }) {
  return <View style={{ gap: 4 }}>
    <Text style={s.label}>{label}</Text>
    {opsi.length === 0 ? <Text style={s.redup}>Pilihan belum tersedia atau belum selesai dimuat.</Text> : opsi.map((item) => <Pressable key={item.id} style={[s.choice, nilai === item.id && s.choiceSelected]} onPress={() => pilih(item.id)} accessibilityRole="button">
      <Text style={{ color: nilai === item.id ? '#fff' : warna.teks }}>{item.label}</Text>
    </Pressable>)}
  </View>;
}

/**
 * Bagian "Dokumen foto", tata letak sama dengan form tahap TJP/MPP (FormTahap). Foto yang sudah
 * tersimpan di server tampil sebagai pratinjau sampai pengguna mengambil foto baru.
 */
export function DokumenFoto({ label, foto, tersimpan, pilih, hapus }: { label: string; foto: string | null; tersimpan?: string | null; pilih: (source: 'kamera' | 'galeri') => void; hapus: () => void }) {
  const kb = foto ? Math.round((new File(foto).size ?? 0) / 1024) : 0;
  const status = foto ? `Siap dikirim ✓ (terkompres, ${kb} KB)` : tersimpan ? 'Tersimpan di server ✓' : 'Belum ada';
  const pratinjau = foto ?? tersimpan ?? null;
  return <View style={{ gap: 6, marginTop: 8 }}>
    <Text style={s.subjudul}>Dokumen foto</Text>
    <View style={s.fotoBaris}>
      <View style={{ flex: 1 }}>
        <Text style={s.fotoLabel}>{label}</Text>
        <Text style={[s.redup, (foto || tersimpan) ? { color: '#1E6B4F' } : null]}>{status}</Text>
      </View>
      <Tombol kecil label="Kamera" onPress={() => pilih('kamera')} />
      <Tombol kecil garis label="Galeri" onPress={() => pilih('galeri')} />
    </View>
    {pratinjau && <Image source={{ uri: pratinjau }} style={s.pratinjau} resizeMode="contain" accessibilityLabel={`Pratinjau ${label}`} />}
    {foto && <Pressable onPress={hapus} accessibilityRole="button"><Text style={{ color: warna.danger, fontWeight: '600' }}>Hapus foto baru</Text></Pressable>}
  </View>;
}

export function Tombol({ label, onPress, mati, garis, bahaya, kecil }: { label: string; onPress: () => void; mati?: boolean; garis?: boolean; bahaya?: boolean; kecil?: boolean }) {
  return <Pressable style={[s.tombol, garis && s.tombolGaris, bahaya && { borderColor: warna.danger }, kecil && s.tombolKecil, mati && { opacity: 0.5 }]} disabled={mati} onPress={onPress} accessibilityRole="button">
    <Text style={[s.tombolTeks, garis && { color: bahaya ? warna.danger : warna.primary }]}>{label}</Text>
  </Pressable>;
}

/** Pilihan pil (Semua / TJP / MPP, Semua / GDG / UBJ) dipakai layar rekap. */
export function Segmen<T extends string>({ nilai, opsi, pilih }: { nilai: T; opsi: readonly T[]; pilih: (v: T) => void }) {
  return (
    <View style={{ flexDirection: 'row', backgroundColor: warna.primaryTint, borderRadius: 10, padding: 4, alignSelf: 'flex-start' }} accessibilityRole="tablist">
      {opsi.map((o) => (
        <Pressable key={o} style={[{ paddingVertical: 8, paddingHorizontal: 16, borderRadius: 8 }, nilai === o && { backgroundColor: '#fff' }]} onPress={() => pilih(o)} accessibilityRole="tab" accessibilityState={{ selected: nilai === o }}>
          <Text style={{ fontWeight: '600', fontSize: 13, color: nilai === o ? warna.primary : warna.teksRedup }}>{o === 'semua' ? 'Semua' : o}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export const s = StyleSheet.create({
  layar: { padding: 16, gap: 12 },
  kartu: { backgroundColor: '#fff', borderRadius: 12, padding: 14, gap: 8, borderWidth: 1, borderColor: warna.garis },
  eyebrow: { color: '#B08A2E', fontSize: 11, fontWeight: '700', letterSpacing: 1.5 },
  judul: { color: warna.teks, fontWeight: '700', fontSize: 21 },
  subjudul: { color: warna.teks, fontWeight: '700', fontSize: 17 },
  id: { color: warna.teks, fontWeight: '700', fontSize: 16 },
  label: { color: warna.teksRedup, fontSize: 13 },
  redup: { color: warna.teksRedup, fontSize: 13 },
  nilai: { color: warna.teks, fontWeight: '600', fontSize: 13, flexShrink: 1, textAlign: 'right' },
  input: { borderWidth: 1, borderColor: warna.garis, borderRadius: 8, padding: 10, fontSize: 16, minHeight: 44, backgroundColor: '#fff', color: warna.teks },
  error: { color: warna.danger, backgroundColor: warna.dangerBg, padding: 10, borderRadius: 8 },
  badge: { backgroundColor: warna.primaryTint, color: warna.primary, fontSize: 12, fontWeight: '600', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  badgeBahaya: { backgroundColor: warna.dangerBg, color: warna.danger },
  tombol: { backgroundColor: warna.primary, borderColor: warna.primary, borderWidth: 1, borderRadius: 8, padding: 12, alignItems: 'center' },
  tombolGaris: { backgroundColor: '#fff' },
  tombolKecil: { paddingVertical: 8, paddingHorizontal: 12 },
  tombolTeks: { color: '#fff', fontWeight: '600' },
  choice: { borderWidth: 1, borderColor: warna.garis, borderRadius: 8, padding: 10 },
  choiceSelected: { backgroundColor: warna.primary, borderColor: warna.primary },
  ringkas: { gap: 6, backgroundColor: '#f6f7fb', borderRadius: 8, padding: 10 },
  ringkasBaris: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  fotoBaris: { flexDirection: 'row', alignItems: 'center', gap: 6, borderTopWidth: 1, borderTopColor: warna.garis, paddingTop: 8 },
  fotoLabel: { color: warna.teks, fontWeight: '500' },
  pratinjau: { width: '100%', height: 200, borderRadius: 8, backgroundColor: warna.garis },
});
