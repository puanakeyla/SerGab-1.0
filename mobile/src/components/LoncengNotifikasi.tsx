import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { DaftarNotifikasi } from '@/lib/notifikasi';
import { useApi } from '@/lib/useApi';
import { warna } from '@/theme';

/** Lonceng di header dasbor; angka belum dibaca dimuat ulang tiap layar kembali fokus. */
export default function LoncengNotifikasi() {
  const { data, muatUlang } = useApi<DaftarNotifikasi>('/notifikasi?limit=1');
  useFocusEffect(useCallback(() => { void muatUlang(); }, [muatUlang]));
  const n = data?.unread_count ?? 0;

  return (
    <Pressable onPress={() => router.push('/notifikasi')} hitSlop={10} accessibilityRole="button" accessibilityLabel={n ? `Notifikasi, ${n} belum dibaca` : 'Notifikasi'}>
      <Ionicons name={n ? 'notifications' : 'notifications-outline'} size={22} color="#fff" />
      {n > 0 && (
        <View style={{ position: 'absolute', top: -4, right: -8, minWidth: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: warna.danger, borderWidth: 1.5, borderColor: warna.primary }}>
          <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700', textAlign: 'center' }}>{n > 9 ? '9+' : n}</Text>
        </View>
      )}
    </Pressable>
  );
}
