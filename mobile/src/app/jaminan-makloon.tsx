import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { s, Tombol } from '@/components/Pengolahan';
import { pesanKegagalan } from '@/lib/api';
import { ambilJaminan, kgTeks, rpTeks, simpanJaminan, type JaminanMakloonItem } from '@/lib/jaminanMakloon';
import { warna } from '@/theme';

type Form = { id: number | null; bentuk: string; rp: string; kapasitas: string };
const FORM_AWAL: Form = { id: null, bentuk: '', rp: '', kapasitas: '' };
const angka = (v: string) => v.replace(/\D/g, '');

/** Jaminan & kapasitas total per makloon (pola Konekto Bulog). Peran: Operasi. */
export default function JaminanMakloon() {
  const [data, setData] = useState<JaminanMakloonItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [cari, setCari] = useState('');
  const [form, setForm] = useState<Form>(FORM_AWAL);
  const [peringatan, setPeringatan] = useState<string | null>(null);
  const [menyimpan, setMenyimpan] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  const muat = useCallback(async () => {
    setLoading(true);
    try {
      setData(await ambilJaminan());
      setGalat(null);
    } catch (e) {
      setGalat(pesanKegagalan(e));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void muat(); }, [muat]);

  const terpilih = data?.find((m) => m.makloon_user_id === form.id);

  function pilih(item: JaminanMakloonItem) {
    setForm({
      id: item.makloon_user_id,
      bentuk: item.jaminan?.bentuk_jaminan ?? '',
      rp: item.jaminan ? String(Math.round(item.jaminan.jaminan_rp)) : '',
      kapasitas: item.jaminan ? String(Math.round(item.jaminan.kapasitas_total_kg)) : '',
    });
    setPeringatan(null);
  }

  async function kirim() {
    if (!form.id) return;
    setMenyimpan(true);
    try {
      await simpanJaminan({ makloon_user_id: form.id, bentuk_jaminan: form.bentuk.trim() || null, jaminan_rp: Number(form.rp), kapasitas_total_kg: Number(form.kapasitas) });
      setForm(FORM_AWAL);
      await muat();
      Alert.alert('Tersimpan', `Jaminan ${terpilih?.nama_maklon ?? 'makloon'} tersimpan.`);
    } catch (e) {
      Alert.alert('Gagal menyimpan jaminan', pesanKegagalan(e));
    } finally {
      setMenyimpan(false);
    }
  }

  // Menyimpan untuk makloon yang sudah punya aturan berarti menimpa; aturan lama tidak disimpan.
  function simpan() {
    if (!form.id || !form.rp || !form.kapasitas) return setPeringatan('Pilih makloon dan lengkapi jaminan serta kapasitas total.');
    if (Number(form.kapasitas) < 1) return setPeringatan('Kapasitas total minimal 1 kg.');
    const lama = terpilih?.jaminan;
    if (!lama) return void kirim();
    Alert.alert('Ganti aturan jaminan?', `${terpilih!.nama_maklon} sudah punya aturan. Aturan lama tidak disimpan di mana pun.\n\nKapasitas: ${kgTeks(lama.kapasitas_total_kg)} → ${kgTeks(Number(form.kapasitas))}\nNilai: ${rpTeks(lama.jaminan_rp)} → ${rpTeks(Number(form.rp))}`, [
      { text: 'Batal', style: 'cancel' },
      { text: 'Ganti aturan', style: 'destructive', onPress: () => void kirim() },
    ]);
  }

  const q = cari.trim().toLowerCase();
  const rows = (data ?? []).filter((m) => !q || m.nama_maklon.toLowerCase().includes(q));

  return (
    <ScrollView contentContainerStyle={s.layar} refreshControl={<RefreshControl refreshing={loading} onRefresh={muat} />}>
      <View style={s.kartu}>
        <Text style={s.eyebrow}>OPERASI</Text>
        <Text style={s.judul}>Jaminan & Kapasitas Makloon</Text>
        <Text style={s.redup}>Kiriman makloon tertahan kalau gabah di tangannya melewati kapasitas total.</Text>
      </View>
      {galat && <Text style={s.error}>{galat}</Text>}

      <View style={s.kartu}>
        <Text style={s.subjudul}>{terpilih ? `Atur jaminan · ${terpilih.nama_maklon}` : 'Input jaminan'}</Text>
        {!terpilih && <Text style={s.redup}>Ketuk kartu makloon di bawah untuk memilihnya.</Text>}
        {peringatan && <Text style={s.error}>{peringatan}</Text>}
        <Text style={s.label}>Bentuk jaminan</Text>
        <TextInput style={s.input} maxLength={200} value={form.bentuk} onChangeText={(v) => setForm((f) => ({ ...f, bentuk: v }))} placeholder="mis. Bank Garansi, Deposito" accessibilityLabel="Bentuk jaminan" />
        <Text style={s.label}>Jaminan (Rp)</Text>
        <TextInput style={s.input} keyboardType="number-pad" value={form.rp} onChangeText={(v) => setForm((f) => ({ ...f, rp: angka(v) }))} accessibilityLabel="Jaminan (Rp)" />
        <Text style={s.label}>Kapasitas total (kg)</Text>
        <TextInput style={s.input} keyboardType="number-pad" value={form.kapasitas} onChangeText={(v) => setForm((f) => ({ ...f, kapasitas: angka(v) }))} accessibilityLabel="Kapasitas total (kg)" />
        <Tombol label={menyimpan ? 'Menyimpan...' : 'Simpan'} mati={menyimpan || !form.id} onPress={simpan} />
      </View>

      <Text style={s.subjudul}>Pantauan Makloon</Text>
      <TextInput style={s.input} value={cari} onChangeText={setCari} placeholder="Cari makloon" accessibilityLabel="Cari makloon" />
      {loading && !data && <ActivityIndicator color={warna.primary} />}
      {rows.map((m) => {
        const j = m.jaminan;
        const p = m.pantauan;
        return (
          <Pressable key={m.makloon_user_id} style={[s.kartu, form.id === m.makloon_user_id && { borderColor: warna.primary, borderWidth: 2 }]} onPress={() => pilih(m)} accessibilityRole="button">
            <Text style={s.id}>{m.nama_maklon}</Text>
            <Text style={s.redup}>{[m.kecamatan, m.kabupaten].filter(Boolean).join(', ') || m.username}</Text>
            <View style={s.ringkas}>
              <Baris label="Bentuk jaminan" nilai={j?.bentuk_jaminan || 'belum dicatat'} />
              <Baris label="Nilai" nilai={j ? rpTeks(j.jaminan_rp) : '—'} />
              <Baris label="Kapasitas total" nilai={j ? kgTeks(j.kapasitas_total_kg) : '—'} />
              <Baris label="Gabah Sudah IN" nilai={kgTeks(p.gabah_masuk)} />
              <Baris label="Estimasi Gabah" nilai={kgTeks(p.gabah_kembali)} />
              <Baris label="Stok Pengurang Gudang" nilai={kgTeks(p.gabah_ditangan)} warna={p.melewati_batas ? warna.danger : undefined} />
              <Baris label="Sisa dapat dikirim" nilai={j ? kgTeks(p.sisa_dapat_diinput_kg) : 'jaminan belum diatur'} warna={j ? (p.sisa_dapat_diinput_kg <= 0 ? warna.danger : '#1E6B4F') : undefined} />
            </View>
            {p.gabah_kembali > p.gabah_masuk && <Text style={{ color: '#1E6B4F', fontSize: 12 }}>Kelebihan setoran {kgTeks(p.gabah_kembali - p.gabah_masuk)} — plafon belum tersentuh</Text>}
          </Pressable>
        );
      })}
      {!loading && rows.length === 0 && <Text style={s.redup}>Tidak ada makloon yang cocok.</Text>}
      <Text style={s.redup}>Stok Pengurang = Gabah Sudah IN − Estimasi Gabah. Sisa = Kapasitas total − Stok Pengurang. Hanya gabah yang No IN-nya sudah terbit yang dihitung.</Text>
    </ScrollView>
  );
}

function Baris({ label, nilai, warna: w }: { label: string; nilai: string; warna?: string }) {
  return (
    <View style={s.ringkasBaris}>
      <Text style={s.label}>{label}</Text>
      <Text style={[s.nilai, w ? { color: w } : null]}>{nilai}</Text>
    </View>
  );
}
