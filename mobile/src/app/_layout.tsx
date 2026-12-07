import { useNetworkState } from 'expo-network';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LoncengNotifikasi from '@/components/LoncengNotifikasi';
import { AuthProvider, useAuth } from '@/lib/auth';
import { useUnggahOtomatis } from '@/lib/foto';
import { boleh, bolehHalaman } from '@/lib/peran';
import { warna } from '@/theme';

function Navigasi() {
  const { user, loading } = useAuth();
  // Hanya role pengunggah foto yang menjalankan antrean unggah.
  useUnggahOtomatis(user && boleh(user, 'foto.unggah') ? user.id : null);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: warna.surface }}>
        <ActivityIndicator color={warna.primary} />
      </View>
    );
  }

  return (
    <>
    <PitaOffline />
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: warna.primary },
        headerTintColor: '#fff',
        contentStyle: { backgroundColor: warna.surface },
      }}
    >
      {/* Proteksi ini hanya UX; otorisasi sebenarnya tetap di server (auth:sanctum + role). */}
      <Stack.Protected guard={!!user}>
        <Stack.Screen name="index" options={{ title: 'SerGab Lampung', headerRight: () => <LoncengNotifikasi /> }} />
        <Stack.Screen name="notifikasi" options={{ title: 'Notifikasi' }} />
        {/* Detail terbuka untuk semua role yang login; server menyaring transaksi yang boleh dilihat. */}
        <Stack.Screen name="detail" options={{ title: 'Transaksi' }} />
        {/* Layar per role: daftarnya dari backend (user.akses), sama dengan menu dasbor. */}
        <Stack.Protected guard={bolehHalaman(user, '/transaksi')}>
          <Stack.Screen name="transaksi" options={{ title: 'Antrean Transaksi' }} />
        </Stack.Protected>
        <Stack.Protected guard={bolehHalaman(user, '/foto')}>
          <Stack.Screen name="foto" options={{ title: 'Foto Transaksi' }} />
        </Stack.Protected>
        <Stack.Protected guard={bolehHalaman(user, '/pengolahan-gabah')}>
          <Stack.Screen name="pengolahan-gabah" options={{ title: 'Pengolahan Gabah' }} />
          <Stack.Screen name="pengolahan-detail" options={{ title: 'Pengolahan' }} />
          <Stack.Screen name="mo" options={{ title: 'Gabungkan ke MO' }} />
          <Stack.Screen name="mo-detail" options={{ title: 'Detail MO' }} />
        </Stack.Protected>
        <Stack.Protected guard={bolehHalaman(user, '/jaminan-makloon')}>
          <Stack.Screen name="jaminan-makloon" options={{ title: 'Jaminan Makloon' }} />
        </Stack.Protected>
        <Stack.Protected guard={bolehHalaman(user, '/rekap')}>
          <Stack.Screen name="rekap" options={{ title: 'Rekap Sergab' }} />
        </Stack.Protected>
        <Stack.Protected guard={bolehHalaman(user, '/rekap-pengolahan')}>
          <Stack.Screen name="rekap-pengolahan" options={{ title: 'Rekap Pengolahan' }} />
        </Stack.Protected>
      </Stack.Protected>
      <Stack.Protected guard={!user}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
    </>
  );
}

/** Pita global saat HP tidak punya koneksi: pengguna tahu kenapa data tidak termuat/tersimpan. */
function PitaOffline() {
  const jaringan = useNetworkState();
  if (jaringan.isConnected !== false && jaringan.isInternetReachable !== false) return null;
  return (
    <SafeAreaView edges={['top']} style={{ backgroundColor: '#8A5A10' }}>
      <Text accessibilityRole="alert" style={{ color: '#fff', textAlign: 'center', fontSize: 13, fontWeight: '600', paddingVertical: 6 }}>
        Offline · isian tersimpan sebagai draft di HP, kirim saat sinyal kembali
      </Text>
    </SafeAreaView>
  );
}

/**
 * Penangkap galat global expo-router: galat render di layar mana pun diganti layar ini,
 * bukan aplikasi tertutup sendiri. "Coba lagi" merender ulang layar yang rusak.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 12, backgroundColor: warna.surface }}>
      <Text style={{ fontSize: 20, fontWeight: '700', color: warna.teks }}>Layar ini mengalami gangguan</Text>
      <Text style={{ color: warna.teksRedup }}>Data di server aman dan draft di HP tidak hilang. Coba lagi; bila terus terjadi, laporkan ke admin beserta keterangan di bawah.</Text>
      <Text selectable style={{ color: warna.danger, backgroundColor: warna.dangerBg, padding: 10, borderRadius: 8, fontSize: 12 }}>{error.message}</Text>
      <Pressable onPress={() => void retry()} accessibilityRole="button" style={{ backgroundColor: warna.primary, borderRadius: 8, padding: 14, alignItems: 'center' }}>
        <Text style={{ color: '#fff', fontWeight: '600' }}>Coba lagi</Text>
      </Pressable>
    </View>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="light" />
      <Navigasi />
    </AuthProvider>
  );
}
