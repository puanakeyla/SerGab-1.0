import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { s } from '@/components/Pengolahan';
import { jaminanSaya, kgTeks, type JaminanSaya } from '@/lib/jaminanMakloon';
import { warna } from '@/theme';

/** Aturan jaminan dari Operasi, baca-saja, di atas form tahap Makloon (sama dengan web). */
export default function PanelJaminanMakloon() {
  const [item, setItem] = useState<JaminanSaya | null>(null);
  // Panel pelengkap: gagal muat cukup disembunyikan, form di bawahnya tetap bisa dipakai.
  useEffect(() => { jaminanSaya().then(setItem).catch(() => setItem(null)); }, []);
  if (!item?.jaminan) return null;
  const j = item.jaminan;
  const p = item.pantauan;
  const baris: [string, string, string?][] = [
    ['Bentuk jaminan', j.bentuk_jaminan || '—'],
    ['Kapasitas total', kgTeks(j.kapasitas_total_kg)],
    ['Gabah Sudah IN', kgTeks(p.gabah_masuk)],
    ['Estimasi Gabah', kgTeks(p.gabah_kembali)],
    ['Stok Pengurang Gudang', `${kgTeks(p.gabah_ditangan)} dari ${kgTeks(j.kapasitas_total_kg)}`, p.melewati_batas ? warna.danger : undefined],
    ['Sisa dapat dikirim', kgTeks(p.sisa_dapat_diinput_kg), p.sisa_dapat_diinput_kg <= 0 ? warna.danger : undefined],
  ];
  return (
    <View style={[s.kartu, { backgroundColor: warna.primaryTint }]}>
      <Text style={s.subjudul}>Aturan jaminan dari Operasi</Text>
      {baris.map(([label, nilai, w]) => (
        <View key={label} style={s.ringkasBaris}>
          <Text style={s.label}>{label}</Text>
          <Text style={[s.nilai, w ? { color: w } : null]}>{nilai}</Text>
        </View>
      ))}
      {p.gabah_kembali > p.gabah_masuk && <Text style={{ color: '#1E6B4F', fontSize: 12 }}>Stok Pengurang Anda 0 karena setoran olahan melebihi gabah ber-No IN sebanyak {kgTeks(p.gabah_kembali - p.gabah_masuk)}. Kapasitas Anda tetap terbuka penuh.</Text>}
    </View>
  );
}
