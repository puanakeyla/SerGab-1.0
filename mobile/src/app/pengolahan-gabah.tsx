import { randomUUID } from 'expo-crypto';
import { router, Stack } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { kg, Pilihan, s, STAGE, Tombol, type Pengolahan } from '@/components/Pengolahan';
import { api, pesanKegagalan } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/useApi';
import { warna } from '@/theme';

type Gudang = { id: number; kode_gudang: string; nama_gudang: string };

const bukaDetail = (id: number) => router.push({ pathname: '/pengolahan-detail', params: { id: String(id) } });

/** Daftar pengolahan + buat baru. Pengisian, Terima/Tolak dilakukan di layar detail (sama dengan web). */
export default function PengolahanGabahPage() {
  const role = useAuth().user!.role.nama_role;
  const bisaBuat = role === 'gudang' || role === 'ub_jastasma';
  const daftar = useApi<{ data: Pengolahan[]; meta: { total: number } }>('/pengolahan-gabah?per_page=100');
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
        <Text style={s.eyebrow}>MODUL PENGOLAHAN GABAH</Text>
        <Text style={s.judul}>Alur GDG & UBJ</Text>
        <Text style={s.redup}>GDG: Gudang → UB Jastasma → Operasi → Pengadaan. UBJ: UB Jastasma → Gudang → Operasi → Pengadaan. Buka detail untuk menerima, menolak, atau mengisi data tahap Anda.</Text>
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

      <Text style={s.subjudul}>Daftar pengolahan ({daftar.data?.meta.total ?? 0})</Text>
      {daftar.loading && !daftar.data && <ActivityIndicator color={warna.primary} />}
      {daftar.data?.data.map((p) => {
        const giliran = p.aksi_tersedia.length > 0;
        const selesai = p.tahapan.filter((t) => t.status === 'diterima').length;
        return (
          <Pressable key={p.id} style={[s.kartu, giliran && { borderColor: '#B08A2E', borderWidth: 2 }]} onPress={() => bukaDetail(p.id)} accessibilityRole="button">
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <Text style={[s.id, { flexShrink: 1 }]}>{p.no_pengolahan}</Text>
              {giliran && <Text style={[s.badge, { backgroundColor: '#B08A2E', color: '#fff' }]}>Giliran Anda</Text>}
            </View>
            <Text style={s.redup}>Alur {p.alur} · {p.makloon?.nama_maklon ?? 'Makloon belum diisi'} · {p.gudang?.nama_gudang ?? 'Gudang'}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Text style={s.badge}>{selesai}/{p.tahapan.length} tahap</Text>
              <Text style={[s.badge, p.status === 'ditolak' && s.badgeBahaya]}>
                {p.status === 'selesai' ? `Selesai · ${p.no_out}` : p.status === 'draft' ? `Draft · ${STAGE[p.current_stage]}` : `${p.status === 'ditolak' ? 'Dikembalikan ke' : 'Aktif:'} ${STAGE[p.current_stage] ?? p.current_stage}`}
              </Text>
            </View>
            {p.penolakan_terakhir && p.status === 'ditolak' && <Text style={s.error}>Ditolak oleh {p.penolakan_terakhir.ditolak_oleh.username}: {p.penolakan_terakhir.catatan}</Text>}
            <Text style={s.redup}>HGL {kg(p.hgl?.hgl_kg)} · Olah {kg(p.lhpk?.kuantum_olah_kg)} · Rendemen {p.rendemen === null ? '—' : `${p.rendemen}%`}</Text>
            <Text style={{ color: warna.primary, fontWeight: '600' }}>{giliran ? 'Buka & kerjakan →' : 'Lihat detail →'}</Text>
          </Pressable>
        );
      })}
      {!daftar.loading && !daftar.data?.data.length && <Text style={s.redup}>Belum ada data pengolahan.</Text>}
    </ScrollView>
  );
}
