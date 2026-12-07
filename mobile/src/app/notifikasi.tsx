import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { api, pesanKegagalan } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { labelTipe, tujuanNotifikasi, waktuNotifikasi, type DaftarNotifikasi, type Notifikasi } from '@/lib/notifikasi';
import { bolehHalaman } from '@/lib/peran';
import { useApi } from '@/lib/useApi';
import { warna } from '@/theme';

/** Daftar notifikasi dengan penanda belum dibaca (pola Konekto Bulog). Semua role. */
export default function LayarNotifikasi() {
  const { user } = useAuth();
  const [hanyaBaru, setHanyaBaru] = useState(false);
  // Tab "Belum dibaca" disaring server: menyaring 50 item terbaru di HP melewatkan yang lebih lama.
  const { data, error, loading, muatUlang } = useApi<DaftarNotifikasi>(`/notifikasi?limit=50${hanyaBaru ? '&belum_dibaca=1' : ''}`);
  // Penanda dibaca lokal supaya titik hilang seketika, tanpa menunggu muat ulang.
  const [dibaca, setDibaca] = useState<Set<number>>(new Set());
  const [semuaDibaca, setSemuaDibaca] = useState(false);

  const belum = (n: Notifikasi) => !n.read_at && !dibaca.has(n.id) && !semuaDibaca;
  const items = (data?.data ?? []).filter((n) => !hanyaBaru || belum(n));
  // Dari unread_count server (seluruh notifikasi), dikurangi yang baru saja dibuka di layar ini.
  const jumlahBelum = semuaDibaca ? 0 : Math.max(0, (data?.unread_count ?? 0) - dibaca.size);

  function buka(n: Notifikasi) {
    if (belum(n)) {
      setDibaca((s) => new Set(s).add(n.id));
      api(`/notifikasi/${n.id}/read`, { method: 'PATCH' }).catch(() => {});
    }
    const t = tujuanNotifikasi(n);
    if (t && (!t.halaman || bolehHalaman(user, t.halaman))) router.push({ pathname: t.pathname, params: t.params });
  }

  async function tandaiSemua() {
    try {
      await api('/notifikasi/read-all', { method: 'PATCH' });
      setSemuaDibaca(true);
    } catch (e) {
      Alert.alert('Gagal menandai notifikasi', pesanKegagalan(e));
    }
  }

  async function segarkan() {
    await muatUlang();
    setDibaca(new Set());
    setSemuaDibaca(false);
  }

  return (
    <FlatList
      data={items}
      keyExtractor={(n) => String(n.id)}
      contentContainerStyle={s.layar}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={segarkan} />}
      ListHeaderComponent={
        <View style={{ gap: 10 }}>
          <View style={s.baris}>
            <View style={s.tab}>
              {[false, true].map((baru) => (
                <Pressable key={String(baru)} onPress={() => setHanyaBaru(baru)} style={[s.tabItem, hanyaBaru === baru && s.tabAktif]} accessibilityRole="tab" accessibilityState={{ selected: hanyaBaru === baru }}>
                  <Text style={[s.tabTeks, hanyaBaru === baru && { color: '#fff' }]}>{baru ? `Belum dibaca (${jumlahBelum})` : 'Semua'}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable onPress={tandaiSemua} disabled={jumlahBelum === 0} accessibilityRole="button">
              <Text style={[s.aksi, jumlahBelum === 0 && { color: warna.teksRedup }]}>Tandai semua</Text>
            </Pressable>
          </View>
          {error && <Text style={s.error}>{error}</Text>}
        </View>
      }
      ListEmptyComponent={!loading ? <Text style={s.kosong}>{hanyaBaru ? 'Semua notifikasi sudah dibaca.' : 'Belum ada notifikasi.'}</Text> : undefined}
      renderItem={({ item: n }) => {
        const baru = belum(n);
        return (
          <Pressable style={[s.item, baru && s.itemBaru]} onPress={() => buka(n)} accessibilityRole="button" accessibilityLabel={`${baru ? 'Belum dibaca. ' : ''}${n.judul}. ${n.pesan}`}>
            <View style={[s.titik, { backgroundColor: baru ? warna.danger : 'transparent' }]} />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={s.baris}>
                <Text style={s.tipe}>{labelTipe(n.tipe)}</Text>
                <Text style={s.waktu}>{waktuNotifikasi(n.created_at)}</Text>
              </View>
              <Text style={[s.judul, baru && { fontWeight: '700' }]}>{n.judul}</Text>
              <Text style={s.pesan}>{n.pesan}</Text>
              {n.actor && <Text style={s.waktu}>oleh {n.actor.nama_maklon ?? n.actor.username}</Text>}
            </View>
          </Pressable>
        );
      }}
    />
  );
}

const s = StyleSheet.create({
  layar: { padding: 16, gap: 8 },
  baris: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  tab: { flexDirection: 'row', backgroundColor: '#fff', borderRadius: 8, borderWidth: 1, borderColor: warna.garis, overflow: 'hidden' },
  tabItem: { paddingVertical: 8, paddingHorizontal: 12 },
  tabAktif: { backgroundColor: warna.primary },
  tabTeks: { color: warna.teks, fontSize: 13, fontWeight: '600' },
  aksi: { color: warna.primary, fontWeight: '600', fontSize: 13 },
  item: { flexDirection: 'row', gap: 10, backgroundColor: '#fff', borderRadius: 10, padding: 12, borderWidth: 1, borderColor: warna.garis },
  itemBaru: { backgroundColor: warna.primaryTint, borderColor: warna.primary },
  titik: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
  tipe: { color: warna.primary, fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  waktu: { color: warna.teksRedup, fontSize: 12 },
  judul: { color: warna.teks, fontSize: 15, fontWeight: '500' },
  pesan: { color: warna.teksRedup, fontSize: 13 },
  kosong: { color: warna.teksRedup, textAlign: 'center', marginTop: 24 },
  error: { color: warna.danger, backgroundColor: warna.dangerBg, padding: 10, borderRadius: 8 },
});
