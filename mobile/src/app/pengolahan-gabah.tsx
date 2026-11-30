import { randomUUID } from 'expo-crypto';
import { Stack } from 'expo-router';
import { useRef, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { api, pesanKegagalan } from '@/lib/api';
import { ambilFoto, IzinDitolak } from '@/lib/foto';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/useApi';
import { warna } from '@/theme';

type Fields = Record<string, string>;
type Makloon = { id: number; nama_maklon: string };
type Gudang = { id: number; kode_gudang: string; nama_gudang: string };
type Pengolahan = {
  id: number;
  no_pengolahan: string;
  alur: 'GDG' | 'UBJ';
  current_stage: string;
  status: string;
  makloon: Makloon | null;
  gudang: Gudang | null;
  rendemen: number | null;
  hgl: { no_nota_timbang: string; tanggal_terima: string; hgl_kg: string; jumlah_karung: number | null; keterangan: string | null } | null;
  lhpk: { no_lhpk: string; tanggal_lhpk: string; kuantum_olah_kg: string; ka1: string | null; ka2: string | null; ka3: string | null; broken_kg: string | null; menir_kg: string | null; katul_kg: string | null } | null;
  penolakan_terakhir: { catatan: string; ditolak_oleh: { username: string } } | null;
  aksi_tersedia: string[];
};

const STAGE: Record<string, string> = { gudang: 'Gudang', ub_jastasma: 'UB Jastasma', operasi: 'Operasi', pengadaan: 'Pengadaan', selesai: 'Selesai' };
const STATUS: Record<string, string> = { menunggu_review: 'Menunggu tindakan', ditolak: 'Perlu diperbaiki', selesai: 'Selesai', dibatalkan: 'Dibatalkan' };
const HGL_FIELDS = [
  ['no_nota_timbang', 'No. nota timbang', 'text'],
  ['tanggal_terima', 'Tanggal terima (YYYY-MM-DD)', 'text'],
  ['hgl_kg', 'HGL (kg)', 'number'],
  ['jumlah_karung', 'Jumlah karung', 'number'],
  ['keterangan', 'Keterangan', 'text'],
] as const;
const LHPK_FIELDS = [
  ['no_lhpk', 'No. LHPK', 'text'],
  ['tanggal_lhpk', 'Tanggal LHPK (YYYY-MM-DD)', 'text'],
  ['kuantum_olah_kg', 'Kuantum olah (kg)', 'number'],
  ['ka1', 'KA 1 (%)', 'number'],
  ['ka2', 'KA 2 (%)', 'number'],
  ['ka3', 'KA 3 (%)', 'number'],
  ['broken_kg', 'Broken (kg)', 'number'],
  ['menir_kg', 'Menir (kg)', 'number'],
  ['katul_kg', 'Katul (kg)', 'number'],
] as const;

const emptyHgl = (): Fields => ({ no_nota_timbang: '', tanggal_terima: '', hgl_kg: '', jumlah_karung: '', keterangan: '' });
const emptyLhpk = (): Fields => ({ no_lhpk: '', tanggal_lhpk: '', kuantum_olah_kg: '', ka1: '', ka2: '', ka3: '', broken_kg: '', menir_kg: '', katul_kg: '' });

export default function PengolahanGabahPage() {
  const { user } = useAuth();
  const role = user!.role.nama_role;
  const daftar = useApi<{ data: Pengolahan[]; meta: { total: number } }>('/pengolahan-gabah?per_page=100');
  const makloonOptions = useApi<{ data: Makloon[] }>(['gudang', 'ub_jastasma'].includes(role) ? '/makloon-options' : null);
  const gudangOptions = useApi<{ data: Gudang[] }>(role === 'ub_jastasma' ? '/gudang-options' : null);
  const [awal, setAwal] = useState<Fields>({ ...emptyHgl(), makloon_user_id: '', gudang_id: '' });
  const [forms, setForms] = useState<Record<number, Fields>>({});
  const [alasan, setAlasan] = useState<Record<number, string>>({});
  const [foto, setFoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [fotoBaris, setFotoBaris] = useState<Record<number, ImagePicker.ImagePickerAsset | null>>({});
  const [bukaForm, setBukaForm] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const kunci = useRef(randomUUID());

  async function unggah(id: number, jenis: string, asset: ImagePicker.ImagePickerAsset) {
    const form = new FormData();
    form.append('jenis_foto', jenis);
    form.append('foto', { uri: asset.uri, name: asset.fileName ?? `${jenis}.jpg`, type: asset.mimeType ?? 'image/jpeg' } as unknown as Blob);
    await api(`/pengolahan-gabah/${id}/foto`, { method: 'POST', body: form, idempotencyKey: randomUUID() });
  }

  async function buat() {
    const isGudang = role === 'gudang';
    const wajib = isGudang
      ? ['makloon_user_id', 'no_nota_timbang', 'tanggal_terima', 'hgl_kg']
      : ['makloon_user_id', 'gudang_id', 'no_lhpk', 'tanggal_lhpk', 'kuantum_olah_kg'];
    if (wajib.some((key) => !awal[key]?.trim())) {
      Alert.alert('Data belum lengkap', 'Lengkapi semua data wajib sebelum menyimpan.');
      return;
    }

    setBusy(true);
    try {
      const body = isGudang
        ? { ...awal, makloon_user_id: Number(awal.makloon_user_id), hgl_kg: Number(awal.hgl_kg), jumlah_karung: awal.jumlah_karung ? Number(awal.jumlah_karung) : null }
        : { ...awal, makloon_user_id: Number(awal.makloon_user_id), gudang_id: Number(awal.gudang_id), kuantum_olah_kg: Number(awal.kuantum_olah_kg), ...decimal(awal, ['ka1', 'ka2', 'ka3', 'broken_kg', 'menir_kg', 'katul_kg']) };
      const response = await api<{ data: Pengolahan }>('/pengolahan-gabah', { method: 'POST', body, idempotencyKey: kunci.current });
      if (foto) await unggah(response.data.id, isGudang ? 'foto_nota_timbang' : 'foto_lhpk', foto);
      kunci.current = randomUUID();
      Alert.alert('Berhasil', `${response.data.no_pengolahan} diteruskan ke ${STAGE[response.data.current_stage]}.`);
      setAwal({ ...emptyHgl(), makloon_user_id: '', gudang_id: '' });
      setFoto(null);
      await daftar.muatUlang();
    } catch (error) {
      Alert.alert('Gagal membuat pengolahan', pesanKegagalan(error));
    } finally {
      setBusy(false);
    }
  }

  async function kirim(item: Pengolahan, jenis: 'hgl' | 'lhpk') {
    const values = forms[item.id] ?? (jenis === 'hgl'
      ? { ...emptyHgl(), no_nota_timbang: item.hgl?.no_nota_timbang ?? '', tanggal_terima: item.hgl?.tanggal_terima ?? '', hgl_kg: item.hgl?.hgl_kg ?? '', jumlah_karung: item.hgl?.jumlah_karung?.toString() ?? '', keterangan: item.hgl?.keterangan ?? '' }
      : { ...emptyLhpk(), no_lhpk: item.lhpk?.no_lhpk ?? '', tanggal_lhpk: item.lhpk?.tanggal_lhpk ?? '', kuantum_olah_kg: item.lhpk?.kuantum_olah_kg ?? '', ka1: item.lhpk?.ka1 ?? '', ka2: item.lhpk?.ka2 ?? '', ka3: item.lhpk?.ka3 ?? '', broken_kg: item.lhpk?.broken_kg ?? '', menir_kg: item.lhpk?.menir_kg ?? '', katul_kg: item.lhpk?.katul_kg ?? '' });
    const wajib = jenis === 'hgl' ? ['no_nota_timbang', 'tanggal_terima', 'hgl_kg'] : ['no_lhpk', 'tanggal_lhpk', 'kuantum_olah_kg'];
    if (wajib.some((key) => !values[key]?.trim())) {
      Alert.alert('Data belum lengkap', 'Lengkapi semua data wajib sebelum mengirim.');
      return;
    }
    setBusy(true);
    try {
      const body = jenis === 'hgl'
        ? { ...values, hgl_kg: Number(values.hgl_kg), jumlah_karung: values.jumlah_karung ? Number(values.jumlah_karung) : null }
        : { ...values, kuantum_olah_kg: Number(values.kuantum_olah_kg), ...decimal(values, ['ka1', 'ka2', 'ka3', 'broken_kg', 'menir_kg', 'katul_kg']) };
      const response = await api<{ data: Pengolahan }>(`/pengolahan-gabah/${item.id}/${jenis}`, { method: 'PATCH', body, idempotencyKey: kunci.current });
      const image = fotoBaris[item.id];
      if (image) await unggah(item.id, jenis === 'hgl' ? 'foto_nota_timbang' : 'foto_lhpk', image);
      kunci.current = randomUUID();
      Alert.alert('Berhasil', `Data diteruskan ke ${STAGE[response.data.current_stage]}.`);
      setBukaForm(null);
      setFotoBaris({ ...fotoBaris, [item.id]: null });
      await daftar.muatUlang();
    } catch (error) {
      Alert.alert('Gagal mengirim', pesanKegagalan(error));
    } finally {
      setBusy(false);
    }
  }

  async function tolak(item: Pengolahan) {
    if ((alasan[item.id] ?? '').trim().length < 5) {
      Alert.alert('Alasan wajib', 'Masukkan alasan penolakan minimal 5 karakter.');
      return;
    }
    setBusy(true);
    try {
      const response = await api<{ data: Pengolahan }>(`/pengolahan-gabah/${item.id}/tolak`, {
        method: 'POST',
        body: { alasan: alasan[item.id].trim() },
        idempotencyKey: kunci.current,
      });
      kunci.current = randomUUID();
      Alert.alert('Ditolak', `Data dikembalikan ke ${STAGE[response.data.current_stage]}.`);
      setAlasan({ ...alasan, [item.id]: '' });
      await daftar.muatUlang();
    } catch (error) {
      Alert.alert('Gagal menolak', pesanKegagalan(error));
    } finally {
      setBusy(false);
    }
  }

  async function pilihFoto(target: number | null, jenis: 'kamera' | 'galeri') {
    try {
      const asset = await ambilFoto(jenis);
      if (!asset) return;
      if (target === null) setFoto(asset);
      else setFotoBaris({ ...fotoBaris, [target]: asset });
    } catch (error) {
      Alert.alert(error instanceof IzinDitolak ? 'Izin dibutuhkan' : 'Gagal membuka foto', pesanKegagalan(error));
    }
  }

  const bisaBuat = role === 'gudang' || role === 'ub_jastasma';
  const initialFields = role === 'gudang' ? HGL_FIELDS : LHPK_FIELDS;

  return (
    <ScrollView
      contentContainerStyle={s.layar}
      refreshControl={<RefreshControl refreshing={daftar.loading} onRefresh={daftar.muatUlang} />}
    >
      <Stack.Screen options={{ title: 'Pengolahan Gabah' }} />
      <View style={s.kartu}>
        <Text style={s.eyebrow}>VALIDASI STATUS GDG / UBJ</Text>
        <Text style={s.judul}>Pengolahan Gabah</Text>
        <Text style={s.redup}>GDG: Gudang → UB Jastasma → Operasi. UBJ: UB Jastasma → Gudang → Operasi.</Text>
      </View>
      {daftar.error && <Text style={s.error}>{daftar.error}</Text>}

      {bisaBuat && (
        <View style={s.kartu}>
          <Text style={s.subjudul}>Buat alur {role === 'gudang' ? 'GDG' : 'UBJ'}</Text>
          <Text style={s.redup}>Alur ditentukan otomatis dari peran akun.</Text>
          <Pilihan
            label="Makloon"
            nilai={awal.makloon_user_id}
            opsi={(makloonOptions.data?.data ?? []).map((m) => ({ id: String(m.id), label: m.nama_maklon }))}
            pilih={(v) => setAwal({ ...awal, makloon_user_id: v })}
          />
          {role === 'ub_jastasma' && <Pilihan
            label="Gudang"
            nilai={awal.gudang_id}
            opsi={(gudangOptions.data?.data ?? []).map((g) => ({ id: String(g.id), label: `${g.kode_gudang} · ${g.nama_gudang}` }))}
            pilih={(v) => setAwal({ ...awal, gudang_id: v })}
          />}
          <Fields fields={initialFields} values={awal} change={(key, value) => setAwal({ ...awal, [key]: value })} />
          <FotoActions foto={foto} pilih={(source) => void pilihFoto(null, source)} />
          <Button label={busy ? 'Menyimpan...' : 'Simpan & teruskan'} disabled={busy} onPress={() => void buat()} />
        </View>
      )}

      <Text style={s.subjudul}>Daftar pengolahan ({daftar.data?.meta.total ?? 0})</Text>
      {daftar.loading && !daftar.data && <ActivityIndicator color={warna.primary} />}
      {daftar.data?.data.map((item) => {
        const editHgl = item.aksi_tersedia.includes('isi_hgl');
        const editLhpk = item.aksi_tersedia.includes('isi_lhpk');
        const fields = editHgl ? HGL_FIELDS : LHPK_FIELDS;
        const formValues = forms[item.id] ?? (editHgl
          ? { ...emptyHgl(), no_nota_timbang: item.hgl?.no_nota_timbang ?? '', tanggal_terima: item.hgl?.tanggal_terima ?? '', hgl_kg: item.hgl?.hgl_kg ?? '', jumlah_karung: item.hgl?.jumlah_karung?.toString() ?? '', keterangan: item.hgl?.keterangan ?? '' }
          : { ...emptyLhpk(), no_lhpk: item.lhpk?.no_lhpk ?? '', tanggal_lhpk: item.lhpk?.tanggal_lhpk ?? '', kuantum_olah_kg: item.lhpk?.kuantum_olah_kg ?? '', ka1: item.lhpk?.ka1 ?? '', ka2: item.lhpk?.ka2 ?? '', ka3: item.lhpk?.ka3 ?? '', broken_kg: item.lhpk?.broken_kg ?? '', menir_kg: item.lhpk?.menir_kg ?? '', katul_kg: item.lhpk?.katul_kg ?? '' });
        return (
          <View key={item.id} style={s.kartu}>
            <Text style={s.id}>{item.no_pengolahan}</Text>
            <Text style={s.redup}>{item.alur} · {item.makloon?.nama_maklon} · {item.gudang?.nama_gudang}</Text>
            <Text style={s.redup}>Tahap: {STAGE[item.current_stage] ?? item.current_stage} · {STATUS[item.status] ?? item.status}</Text>
            {item.penolakan_terakhir && item.status === 'ditolak' && <Text style={s.error}>Ditolak: {item.penolakan_terakhir.catatan}</Text>}
            <Text style={s.redup}>HGL {item.hgl?.hgl_kg ?? '—'} kg · Olah {item.lhpk?.kuantum_olah_kg ?? '—'} kg · Rendemen {item.rendemen === null ? '—' : `${item.rendemen}%`}</Text>
            {editHgl || editLhpk ? (
              <>
                <Button label={bukaForm === item.id ? 'Tutup form' : `Isi / perbaiki ${editHgl ? 'HGL' : 'LHPK'}`} outline onPress={() => setBukaForm(bukaForm === item.id ? null : item.id)} />
                {bukaForm === item.id && (
                  <>
                    <Fields fields={fields} values={formValues} change={(key, value) => setForms({ ...forms, [item.id]: { ...formValues, [key]: value } })} />
                    <FotoActions foto={fotoBaris[item.id] ?? null} pilih={(source) => void pilihFoto(item.id, source)} />
                    <Button label={busy ? 'Mengirim...' : 'Simpan & teruskan'} disabled={busy} onPress={() => void kirim(item, editHgl ? 'hgl' : 'lhpk')} />
                  </>
                )}
              </>
            ) : null}
            {item.aksi_tersedia.includes('tolak') && (
              <>
                <TextInput style={s.input} value={alasan[item.id] ?? ''} onChangeText={(value) => setAlasan({ ...alasan, [item.id]: value })} placeholder="Alasan penolakan (min. 5 karakter)" multiline accessibilityLabel="Alasan penolakan" />
                <Button label="Tolak & kembalikan" outline danger disabled={busy || (alasan[item.id] ?? '').trim().length < 5} onPress={() => Alert.alert('Tolak pengolahan?', 'Data akan dikembalikan satu tahap untuk diperbaiki.', [{ text: 'Batal', style: 'cancel' }, { text: 'Tolak', style: 'destructive', onPress: () => void tolak(item) }])} />
              </>
            )}
          </View>
        );
      })}
      {!daftar.loading && !daftar.data?.data.length && <Text style={s.redup}>Belum ada data pengolahan.</Text>}
    </ScrollView>
  );
}

function decimal(values: Fields, keys: string[]) {
  return Object.fromEntries(keys.map((key) => [key, values[key] === '' ? null : Number(values[key])]));
}

function Fields({ fields, values, change }: { fields: readonly (readonly [string, string, string])[]; values: Fields; change: (key: string, value: string) => void }) {
  return <View style={{ gap: 8 }}>{fields.map(([key, label, type]) => <View key={key} style={{ gap: 4 }}>
    <Text style={s.label}>{label}</Text>
    <TextInput style={s.input} value={values[key] ?? ''} onChangeText={(value) => change(key, value)} keyboardType={type === 'number' ? 'decimal-pad' : 'default'} accessibilityLabel={label} />
  </View>)}</View>;
}

function Pilihan({ label, nilai, opsi, pilih }: { label: string; nilai: string; opsi: { id: string; label: string }[]; pilih: (value: string) => void }) {
  return <View style={{ gap: 4 }}>
    <Text style={s.label}>{label}</Text>
    {opsi.length === 0 ? <Text style={s.redup}>Pilihan belum tersedia atau belum selesai dimuat.</Text> : opsi.map((item) => <Pressable key={item.id} style={[s.choice, nilai === item.id && s.choiceSelected]} onPress={() => pilih(item.id)} accessibilityRole="button">
      <Text style={{ color: nilai === item.id ? '#fff' : warna.teks }}>{item.label}</Text>
    </Pressable>)}
  </View>;
}

function FotoActions({ foto, pilih }: { foto: ImagePicker.ImagePickerAsset | null; pilih: (source: 'kamera' | 'galeri') => void }) {
  return <View style={{ gap: 6 }}>
    <Text style={s.label}>{foto ? `Foto dipilih: ${foto.fileName ?? 'gambar'}` : 'Foto dokumen (opsional)'}</Text>
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Button label="Kamera" outline onPress={() => pilih('kamera')} />
      <Button label="Galeri" outline onPress={() => pilih('galeri')} />
    </View>
  </View>;
}

function Button({ label, onPress, disabled, outline, danger }: { label: string; onPress: () => void; disabled?: boolean; outline?: boolean; danger?: boolean }) {
  return <Pressable style={[s.button, outline && s.buttonOutline, danger && s.buttonDanger, disabled && { opacity: 0.5 }]} disabled={disabled} onPress={onPress} accessibilityRole="button">
    <Text style={[s.buttonText, outline && { color: danger ? warna.danger : warna.primary }]}>{label}</Text>
  </Pressable>;
}

const s = StyleSheet.create({
  layar: { padding: 16, gap: 12 },
  kartu: { backgroundColor: '#fff', borderRadius: 12, padding: 14, gap: 8, borderWidth: 1, borderColor: warna.garis },
  eyebrow: { color: warna.primary, fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  judul: { color: warna.teks, fontWeight: '700', fontSize: 21 },
  subjudul: { color: warna.teks, fontWeight: '700', fontSize: 17 },
  id: { color: warna.teks, fontWeight: '700', fontSize: 16 },
  label: { color: warna.teksRedup, fontSize: 13 },
  redup: { color: warna.teksRedup, fontSize: 13 },
  input: { borderWidth: 1, borderColor: warna.garis, borderRadius: 8, padding: 10, fontSize: 16, minHeight: 44, backgroundColor: '#fff', color: warna.teks },
  error: { color: warna.danger, backgroundColor: warna.dangerBg, padding: 10, borderRadius: 8 },
  button: { backgroundColor: warna.primary, borderColor: warna.primary, borderWidth: 1, borderRadius: 8, padding: 12, alignItems: 'center' },
  buttonOutline: { backgroundColor: '#fff' },
  buttonDanger: { borderColor: warna.danger },
  buttonText: { color: '#fff', fontWeight: '600' },
  choice: { borderWidth: 1, borderColor: warna.garis, borderRadius: 8, padding: 10 },
  choiceSelected: { backgroundColor: warna.primary, borderColor: warna.primary },
});
