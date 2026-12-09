import { randomUUID } from 'expo-crypto';
import { useNetworkState } from 'expo-network';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import {
  bodyTahap, DokumenFoto, HGL_FIELDS, HGL_WAJIB, HglRingkas, hariIni, hitungRendemen, isianAwal, IsianForm, keterangan, labelStatus,
  LHPK_FIELDS, LHPK_WAJIB, LhpkRingkas, Pilihan, s, STAGE, tanggalJam, Tombol, unggahFoto, type Fields, type Pengolahan,
} from '@/components/Pengolahan';
import { api, pesanKegagalan } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { bacaDraft, hapusBerkas, hapusDraft, simpanDraft } from '@/lib/draftPengolahan';
import { ambilJatah, DATA_MILIK, kirimKoreksi } from '@/lib/koreksi';
import { ambilFoto, folderDraft, IzinDitolak, kompres } from '@/lib/foto';
import { useApi } from '@/lib/useApi';
import { warna } from '@/theme';

const DRAFT_AMAN = 'Isian tetap tersimpan sebagai draft di HP. Kirim lagi saat sinyal kembali.';

/** Detail satu pengolahan, setara halaman web /pengolahan-gabah/:id. */
export default function PengolahanDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const user = useAuth().user!;
  const { data, error, loading, muatUlang } = useApi<{ data: Pengolahan }>(`/pengolahan-gabah/${id}`);
  const p = data?.data;
  const aksi = p?.aksi_tersedia ?? [];
  const isiJenis: 'hgl' | 'lhpk' | null = aksi.includes('isi_hgl') ? 'hgl' : aksi.includes('isi_lhpk') ? 'lhpk' : null;
  const indexAktif = p ? p.tahapan.findIndex((t) => t.tahap === p.current_stage) : -1;
  const diperiksa = p && indexAktif > 0 ? p.tahapan[indexAktif - 1].tahap : null;

  const [terbuka, setTerbuka] = useState<Set<string>>(new Set());
  const toggle = (tahap: string) => setTerbuka((lama) => {
    const baru = new Set(lama);
    if (baru.has(tahap)) baru.delete(tahap);
    else baru.add(tahap);
    return baru;
  });

  return (
    <ScrollView contentContainerStyle={s.layar} refreshControl={<RefreshControl refreshing={loading} onRefresh={muatUlang} />}>
      <Stack.Screen options={{ title: p?.no_pengolahan ?? 'Pengolahan' }} />
      {error && <Text style={s.error}>{error}</Text>}
      {p && (
        <>
          <View style={s.kartu}>
            <Text style={s.eyebrow}>PENGOLAHAN ALUR {p.alur}</Text>
            <Text style={s.id}>{p.no_pengolahan}</Text>
            <Text style={s.redup}>Gudang: <Text style={s.nilai}>{p.gudang?.nama_gudang ?? '—'}</Text> · Makloon: <Text style={s.nilai}>{p.makloon?.nama_maklon ?? '—'}</Text></Text>
            {p.no_out && <Text style={s.redup}>Nomor OUT: <Text style={s.nilai}>{p.no_out}</Text> · {p.tanggal_out}</Text>}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Text style={s.badge}>{p.tahapan.filter((t) => t.status === 'diterima').length}/{p.tahapan.length} tahap</Text>
              <Text style={[s.badge, p.status === 'ditolak' && s.badgeBahaya]}>{p.status === 'selesai' ? 'Selesai · terkunci' : `Aktif: ${STAGE[p.current_stage] ?? p.current_stage}`}</Text>
            </View>
          </View>

          {p.riwayat_penolakan.length > 0 && (
            <View style={s.kartu}>
              <Text style={s.subjudul}>Riwayat penolakan</Text>
              {p.riwayat_penolakan.map((r, i) => (
                <Text key={i} style={s.error}><Text style={{ fontWeight: '700' }}>{STAGE[r.tahap] ?? r.tahap}</Text> ({r.ditolak_oleh ?? '—'}, {tanggalJam(r.ditolak_pada)}): {r.catatan}</Text>
              ))}
            </View>
          )}

          {p.tahapan.map((t, i) => {
            const aktif = t.tahap === p.current_stage;
            const sudah = t.status === 'diterima';
            const ringkas = t.tahap === 'gudang' ? <HglRingkas p={p} />
              : t.tahap === 'ub_jastasma' ? <LhpkRingkas p={p} />
              : t.tahap === 'pengadaan' && p.no_out ? <Text style={s.redup}>Nomor OUT {p.no_out}, tanggal OUT {p.tanggal_out}.</Text>
              : <Text style={s.redup}>Tahap ini memeriksa data; tidak ada input data sendiri.</Text>;
            const adaData = (t.tahap === 'gudang' && p.hgl) || (t.tahap === 'ub_jastasma' && p.lhpk) || (t.tahap === 'pengadaan' && p.no_out) || t.tahap === 'operasi';
            return (
              <View key={t.tahap} style={[s.kartu, aktif && { borderColor: warna.primary, borderWidth: 2 }, t.status === 'belum' && { opacity: 0.6 }]}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                  <Text style={[gaya.lingkar, sudah && gaya.lingkarSelesai, aktif && gaya.lingkarAktif]}>{sudah ? '✓' : i + 1}</Text>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={s.subjudul}>{STAGE[t.tahap]}</Text>
                    <Text style={s.redup}>{keterangan(t.tahap, p.alur)}</Text>
                    {t.terkunci_pada && <Text style={{ color: '#1E6B4F', fontSize: 12, fontWeight: '600' }}>🔒 Dikunci {tanggalJam(t.terkunci_pada)}</Text>}
                  </View>
                </View>
                <Text style={[s.badge, { alignSelf: 'flex-start' }, t.status === 'ditolak' && s.badgeBahaya]}>{labelStatus(t.status, t.tahap, p)}</Text>

                {adaData && t.status !== 'belum' && (
                  <>
                    <Pressable onPress={() => toggle(t.tahap)} accessibilityRole="button" accessibilityState={{ expanded: terbuka.has(t.tahap) }}>
                      <Text style={{ color: warna.primary, fontWeight: '600' }}>{terbuka.has(t.tahap) ? 'Sembunyikan detail' : 'Lihat detail'}</Text>
                    </Pressable>
                    {terbuka.has(t.tahap) && ringkas}
                  </>
                )}

                {aktif && diperiksa && (aksi.includes('terima') || aksi.includes('tolak')) && (
                  <PanelPeriksa p={p} diperiksa={diperiksa} onBerubah={muatUlang} />
                )}
                {t.tahap === 'pengadaan' && p.mo_id && t.status !== 'belum' && (
                  <Tombol garis={!aktif || p.status === 'selesai'} label={`${p.no_mo ? `MO ${p.no_mo}` : 'Detail MO'}${aktif && p.status !== 'selesai' ? ' · terbitkan OUT' : ''} →`} onPress={() => router.push({ pathname: '/mo-detail', params: { id: String(p.mo_id) } })} />
                )}
                {/* MO dikembalikan Pengadaan: Operasi mengirim ulang/membatalkan dari layar MO. */}
                {t.tahap === 'operasi' && aktif && p.mo_id && (
                  <Tombol label={`${p.no_mo ? `MO ${p.no_mo}` : 'Detail MO'} · kirim ulang / batalkan →`} onPress={() => router.push({ pathname: '/mo-detail', params: { id: String(p.mo_id) } })} />
                )}
                {/* Operasi meneruskan lewat MO (sama dengan web GabungMoForm). */}
                {aktif && t.tahap === 'operasi' && aksi.includes('masuk_mo') && (
                  <Tombol label="Gabungkan LHPK jadi MO →" onPress={() => router.push({ pathname: '/mo', params: { id: String(p.id) } })} />
                )}
                {/* Koreksi hanya untuk pengolahan selesai, di tahap milik petugas yang login (kontrak API #9). */}
                {p.status === 'selesai' && t.tahap === user.role.nama_role && DATA_MILIK[t.tahap] && (
                  <PanelKoreksi p={p} jenis={DATA_MILIK[t.tahap]} onBerubah={muatUlang} />
                )}
                {aktif && isiJenis && (
                  <FormIsi key={`${p.id}-${p.status}`} p={p} jenis={isiJenis} userId={user.id} onBerubah={muatUlang} />
                )}
              </View>
            );
          })}
        </>
      )}
    </ScrollView>
  );
}

/** Terima (kunci data tahap sebelumnya) atau Tolak (kembalikan dengan alasan). */
function PanelPeriksa({ p, diperiksa, onBerubah }: { p: Pengolahan; diperiksa: string; onBerubah: () => void }) {
  const [alasan, setAlasan] = useState('');
  const [tanggalOut, setTanggalOut] = useState(hariIni());
  const [proses, setProses] = useState(false);
  const kunci = useRef(randomUUID());
  const isPengadaan = p.current_stage === 'pengadaan';

  async function jalankan(aksi: 'terima' | 'tolak') {
    if (aksi === 'terima' && isPengadaan && !/^\d{4}-\d{2}-\d{2}$/.test(tanggalOut)) {
      Alert.alert('Tanggal OUT wajib', 'Isi tanggal OUT dengan format YYYY-MM-DD.');
      return;
    }
    setProses(true);
    try {
      const res = await api<{ data: Pengolahan }>(`/pengolahan-gabah/${p.id}/${aksi}`, {
        method: 'POST',
        body: aksi === 'tolak' ? { alasan: alasan.trim() } : isPengadaan ? { tanggal_out: tanggalOut } : {},
        idempotencyKey: kunci.current,
      });
      kunci.current = randomUUID();
      Alert.alert(aksi === 'tolak' ? 'Ditolak' : 'Diterima', aksi === 'tolak'
        ? `Dikembalikan ke ${STAGE[res.data.current_stage]} untuk diperbaiki.`
        : res.data.status === 'selesai' ? `Selesai. Nomor OUT ${res.data.no_out}.`
        : res.data.current_stage === p.current_stage ? 'Data dikunci. Sekarang isi data tahap Anda.'
        : `Data dikunci dan diteruskan ke ${STAGE[res.data.current_stage]}.`);
      setAlasan('');
      onBerubah();
    } catch (e) {
      Alert.alert(aksi === 'tolak' ? 'Gagal menolak' : 'Gagal menerima', pesanKegagalan(e));
    } finally {
      setProses(false);
    }
  }

  return (
    <View style={gaya.panel}>
      <Text style={s.label}>
        Giliran Anda memeriksa data {STAGE[diperiksa]}. {p.aksi_tersedia.includes('terima') ? `Terima untuk mengunci datanya${isPengadaan ? ' dan menerbitkan Nomor OUT' : ''}, atau tolak` : 'Gabungkan ke MO, atau tolak'} untuk mengembalikannya.
      </Text>
      {isPengadaan && <TextInput style={s.input} value={tanggalOut} onChangeText={setTanggalOut} placeholder="Tanggal OUT (YYYY-MM-DD)" accessibilityLabel="Tanggal OUT" />}
      {!p.aksi_tersedia.includes('masuk_mo') && <Tombol
        label={proses ? 'Memproses...' : isPengadaan ? 'Terima & terbitkan OUT' : 'Terima & kunci'}
        mati={proses}
        onPress={() => Alert.alert('Terima data tahap ini?', `Data ${STAGE[diperiksa]} akan dikunci dan tidak bisa diubah lagi.`, [
          { text: 'Batal', style: 'cancel' },
          { text: 'Terima', onPress: () => void jalankan('terima') },
        ])}
      />}
      <TextInput style={s.input} value={alasan} onChangeText={setAlasan} placeholder="Alasan penolakan (min. 5 karakter)" multiline maxLength={500} accessibilityLabel="Alasan penolakan" />
      <Tombol
        garis bahaya label="Tolak & kembalikan"
        mati={proses || alasan.trim().length < 5}
        onPress={() => Alert.alert('Tolak dan kembalikan?', `Pengolahan dikembalikan ke ${STAGE[diperiksa]} untuk diperbaiki.`, [
          { text: 'Batal', style: 'cancel' },
          { text: 'Tolak', style: 'destructive', onPress: () => void jalankan('tolak') },
        ])}
      />
    </View>
  );
}

/** Form tahap Anda (HGL atau LHPK). Isian & foto otomatis jadi draft di HP sampai terkirim. */
function FormIsi({ p, jenis, userId, onBerubah }: { p: Pengolahan; jenis: 'hgl' | 'lhpk'; userId: number; onBerubah: () => void }) {
  const tahapPertama = p.tahapan[0]?.tahap === p.current_stage;
  const makloon = useApi<{ data: { id: number; nama_maklon: string }[] }>(tahapPertama ? '/makloon-options' : null);
  const [form, setForm] = useState<Fields>(() => isianAwal(p, jenis));
  const [foto, setFoto] = useState<string | null>(null);
  const [siap, setSiap] = useState(false);
  const [proses, setProses] = useState(false);
  const [draftJam, setDraftJam] = useState<string | null>(null);
  const jaringan = useNetworkState();
  const offline = jaringan.isConnected === false || jaringan.isInternetReachable === false;
  const kunci = useRef(randomUUID());
  const tersimpan = (jenis === 'hgl' ? p.hgl : p.lhpk)?.foto[0]?.url ?? null;
  const berikut = p.tahapan[p.tahapan.findIndex((t) => t.tahap === p.current_stage) + 1]?.tahap;

  useEffect(() => {
    bacaDraft(userId, p.id)
      .then((d) => {
        if (!d) return;
        setForm((awal) => ({ ...awal, ...d.form }));
        setFoto(d.foto);
      })
      .catch(() => {})
      .finally(() => setSiap(true));
  }, [userId, p.id]);
  useEffect(() => {
    if (!siap) return;
    const t = setTimeout(() => void simpanDraft(userId, p.id, { form, foto })
      .then(() => setDraftJam(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })))
      .catch(() => {}), 400);
    return () => clearTimeout(t);
  }, [siap, userId, p.id, form, foto]);

  async function pilihFoto(sumber: 'kamera' | 'galeri') {
    try {
      const asset = await ambilFoto(sumber);
      if (!asset) return;
      setProses(true);
      const uri = (await kompres(asset, folderDraft)).uri;
      hapusBerkas(foto);
      setFoto(uri);
    } catch (e) {
      Alert.alert(e instanceof IzinDitolak ? 'Izin dibutuhkan' : 'Gagal membuka foto', pesanKegagalan(e));
    } finally {
      setProses(false);
    }
  }

  /**
   * Simpan draft ke server (sama dengan web & TJP/MPP): boleh belum lengkap, tidak pindah tahap,
   * dan bisa dilanjutkan dari web. Foto ikut diunggah karena baris data tahap sudah ada.
   */
  async function simpanKeServer() {
    if (offline) {
      Alert.alert('Sedang offline', 'Isian & foto sudah tersimpan sebagai draft di HP. Simpan ke server saat sinyal kembali.');
      return;
    }
    setProses(true);
    try {
      const { makloon_user_id: makloonId, ...isi } = form;
      await api(`/pengolahan-gabah/${p.id}/${jenis}`, {
        method: 'PATCH',
        body: {
          aksi: 'draft',
          ...Object.fromEntries(Object.entries(isi).map(([k, v]) => [k, v === '' ? null : v])),
          ...(tahapPertama && makloonId ? { makloon_user_id: Number(makloonId) } : {}),
        },
        idempotencyKey: kunci.current,
      });
      if (foto) await unggahFoto(p.id, jenis === 'hgl' ? 'foto_nota_timbang' : 'foto_lhpk', foto);
      kunci.current = randomUUID();
      await hapusDraft(userId, p.id);
      Alert.alert('Draft tersimpan', 'Draft tersimpan di server dan bisa dilanjutkan dari web maupun HP.');
      onBerubah();
    } catch (e) {
      Alert.alert('Gagal menyimpan draft', `${pesanKegagalan(e)}\n\n${DRAFT_AMAN}`);
    } finally {
      setProses(false);
    }
  }

  async function kirim() {
    const wajib = [...(jenis === 'hgl' ? HGL_WAJIB : LHPK_WAJIB), ...(tahapPertama ? ['makloon_user_id'] : [])];
    if (wajib.some((k) => !form[k]?.trim())) {
      Alert.alert('Data belum lengkap', 'Lengkapi semua data wajib sebelum mengirim.');
      return;
    }
    if (offline) {
      Alert.alert('Sedang offline', DRAFT_AMAN);
      return;
    }
    setProses(true);
    try {
      const isi = bodyTahap(jenis, form);
      const body = tahapPertama ? { ...isi, makloon_user_id: Number(form.makloon_user_id) } : isi;
      // Foto wajib ada di server sebelum kirim: simpan draft → unggah foto → kirim.
      if (foto) {
        await api(`/pengolahan-gabah/${p.id}/${jenis}`, { method: 'PATCH', body: { ...body, aksi: 'draft' }, idempotencyKey: randomUUID() });
        await unggahFoto(p.id, jenis === 'hgl' ? 'foto_nota_timbang' : 'foto_lhpk', foto);
      }
      await api(`/pengolahan-gabah/${p.id}/${jenis}`, { method: 'PATCH', body, idempotencyKey: kunci.current });
      kunci.current = randomUUID();
      await hapusDraft(userId, p.id);
      Alert.alert('Terkirim', `Data diteruskan ke ${STAGE[berikut] ?? 'tahap berikutnya'}.`);
      onBerubah();
    } catch (e) {
      Alert.alert('Gagal mengirim', `${pesanKegagalan(e)}\n\n${DRAFT_AMAN}`);
    } finally {
      setProses(false);
    }
  }

  return (
    <View style={gaya.panel}>
      <Text style={s.label}>{p.status === 'ditolak' ? 'Perbaiki data sesuai catatan penolakan, lalu kirim ulang.' : `Giliran Anda mengisi data ${jenis === 'hgl' ? 'HGL' : 'LHPK'}.`}</Text>
      {tahapPertama && (
        <Pilihan
          label="Makloon"
          nilai={form.makloon_user_id}
          opsi={(makloon.data?.data ?? []).map((m) => ({ id: String(m.id), label: m.nama_maklon }))}
          pilih={(v) => setForm({ ...form, makloon_user_id: v })}
        />
      )}
      {offline && <Text style={s.error}>Offline. Isian & foto tersimpan sebagai draft di HP; kirim saat sinyal kembali.</Text>}
      <IsianForm fields={jenis === 'hgl' ? HGL_FIELDS : LHPK_FIELDS} values={form} change={(k, v) => setForm({ ...form, [k]: v })} />
      {jenis === 'lhpk' && (
        <View style={s.ringkas}>
          <Text style={s.redup}>Rendemen otomatis: <Text style={s.nilai}>{hitungRendemen(p.hgl?.hgl_kg, form.kuantum_olah_kg)}</Text></Text>
          {!p.hgl && <Text style={s.redup}>Dihitung setelah data HGL Gudang ada.</Text>}
        </View>
      )}
      <DokumenFoto
        label={jenis === 'hgl' ? 'Foto Nota Timbang' : 'Foto LHPK/HPK'}
        foto={foto}
        tersimpan={tersimpan}
        pilih={(sumber) => void pilihFoto(sumber)}
        hapus={() => { hapusBerkas(foto); setFoto(null); }}
      />
      <Text style={s.redup}>Simpan draft menyimpan isian & foto di server (bisa dilanjutkan dari web). Saat sinyal putus, isian tetap tersimpan sementara di HP.</Text>
      {draftJam && <Text style={[s.redup, { color: '#1E6B4F' }]}>✓ Draft tersimpan di HP {draftJam}</Text>}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Tombol garis label={proses ? 'Menyimpan...' : 'Simpan draft'} mati={proses} onPress={() => void simpanKeServer()} /></View>
        <View style={{ flex: 1 }}><Tombol label={proses ? 'Mengirim...' : `Kirim ke ${STAGE[berikut] ?? 'tahap berikutnya'}`} mati={proses} onPress={() => void kirim()} /></View>
      </View>
    </View>
  );
}

/** Koreksi data terkunci milik petugas. Tiap koreksi tersimpan memakai satu jatah dari Admin. */
function PanelKoreksi({ p, jenis, onBerubah }: { p: Pengolahan; jenis: 'hgl' | 'lhpk'; onBerubah: () => void }) {
  const [sisa, setSisa] = useState<number | null>(null);
  const [form, setForm] = useState<Fields | null>(null);
  const [alasan, setAlasan] = useState('');
  const [proses, setProses] = useState(false);
  const label = jenis === 'hgl' ? 'HGL' : 'LHPK';
  const awal = isianAwal(p, jenis);
  const berubah = form ? Object.keys(form).filter((k) => form[k] !== (awal[k] ?? '')).length : 0;

  useEffect(() => { ambilJatah().then(setSisa).catch(() => setSisa(0)); }, []);

  async function simpan() {
    setProses(true);
    try {
      if (!form) return;
      const baru = await kirimKoreksi(p.id, bodyTahap(jenis, form), alasan);
      setSisa(baru);
      setForm(null);
      setAlasan('');
      Alert.alert('Koreksi tersimpan', `Sisa jatah koreksi Anda ${baru}.`);
      onBerubah();
    } catch (e) {
      Alert.alert('Gagal menyimpan koreksi', pesanKegagalan(e));
    } finally {
      setProses(false);
    }
  }

  const habis = sisa !== null && sisa <= 0;
  return (
    <View style={[gaya.panel, { backgroundColor: '#FDF4E3', marginHorizontal: -12, paddingHorizontal: 12, paddingBottom: 12 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={s.subjudul}>Koreksi data {label}</Text>
          <Text style={s.redup}>Data terkunci. Tiap koreksi memakai satu jatah.</Text>
        </View>
        <View style={[gaya.jatah, habis && { borderColor: warna.danger, backgroundColor: warna.dangerBg }]} accessibilityLabel={`Sisa jatah koreksi ${sisa ?? 'memuat'}`}>
          <Text style={[gaya.jatahLabel, habis && { color: warna.danger }]}>SISA JATAH</Text>
          <Text style={[gaya.jatahAngka, habis && { color: warna.danger }]}>{sisa ?? '…'}</Text>
        </View>
      </View>
      {habis && <Text style={s.error}>Jatah koreksi habis. Minta Admin menambah jatah Anda.</Text>}
      {!form && !habis && <Tombol label={`Koreksi data ${label}`} mati={sisa === null} onPress={() => setForm(awal)} />}
      {form && (
        <>
          <IsianForm fields={jenis === 'hgl' ? HGL_FIELDS : LHPK_FIELDS} values={form} change={(k, v) => setForm({ ...form, [k]: v })} />
          <Text style={s.label}>Alasan koreksi</Text>
          <TextInput style={s.input} value={alasan} onChangeText={setAlasan} placeholder="mis. salah ketik kuantum (min. 5 karakter)" multiline maxLength={500} accessibilityLabel="Alasan koreksi" />
          <Text style={s.redup}>{berubah ? `${berubah} isian diubah` : 'Belum ada isian yang diubah'}</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Tombol garis label="Batal" mati={proses} onPress={() => { setForm(null); setAlasan(''); }} /></View>
            <View style={{ flex: 1 }}>
              <Tombol
                label={proses ? 'Menyimpan...' : 'Simpan koreksi'}
                mati={proses || berubah === 0 || alasan.trim().length < 5}
                onPress={() => Alert.alert(`Simpan koreksi ${label}?`, `Jatah koreksi berkurang ${sisa} → ${(sisa ?? 1) - 1}.`, [
                  { text: 'Batal', style: 'cancel' },
                  { text: 'Simpan', onPress: () => void simpan() },
                ])}
              />
            </View>
          </View>
        </>
      )}
    </View>
  );
}

const gaya = {
  jatah: { alignItems: 'center' as const, borderWidth: 1, borderColor: warna.primary, borderRadius: 8, paddingVertical: 4, paddingHorizontal: 10, backgroundColor: '#fff' },
  jatahLabel: { fontSize: 9, fontWeight: '700' as const, color: warna.primary, letterSpacing: 0.5 },
  jatahAngka: { fontSize: 20, fontWeight: '800' as const, color: warna.primary },
  panel: { gap: 8, borderTopWidth: 1, borderTopColor: warna.garis, paddingTop: 10 },
  lingkar: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: warna.garis, textAlign: 'center' as const, textAlignVertical: 'center' as const, lineHeight: 28, color: warna.teksRedup, fontWeight: '700' as const, overflow: 'hidden' as const },
  lingkarSelesai: { backgroundColor: '#1E6B4F', borderColor: '#1E6B4F', color: '#fff' },
  lingkarAktif: { borderColor: '#B08A2E', color: '#B08A2E', borderWidth: 2 },
};
