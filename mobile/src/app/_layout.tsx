import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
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
