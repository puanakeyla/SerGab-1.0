// DATA CONTOH untuk halaman Jaminan Makloon selama backend-nya belum ada.
// ponytail: penyimpanan di memori (hilang saat reload); ganti isi queryFn di hooks/useJaminanMakloon.ts
// dengan GET/POST /api/operasi/jaminan-makloon & GET /api/jaminan-saya begitu endpoint-nya dibuat.

import type { JaminanMakloonItem, JaminanSaya, SimpanJaminanMakloonPayload } from '../hooks/useJaminanMakloon'

type Mentah = Omit<JaminanMakloonItem, 'pantauan'> & { gabah_masuk: number; gabah_kembali: number }

/**
 * Rumus yang sama dengan Konekto Bulog (JaminanMakloonController):
 * - di tangan = Gabah Sudah IN − Estimasi Gabah, ditahan di 0;
 * - sisa      = kapasitas total − di tangan, ditahan di 0.
 */
export function hitungPantauan(masuk: number, kembali: number, kapasitas: number | null): JaminanMakloonItem['pantauan'] {
  const ditangan = Math.max(0, masuk - kembali)
  return {
    gabah_masuk: masuk,
    gabah_kembali: kembali,
    gabah_ditangan: ditangan,
    sisa_dapat_diinput_kg: kapasitas === null ? 0 : Math.max(0, kapasitas - ditangan),
    melewati_batas: kapasitas === null ? false : ditangan > kapasitas,
  }
}

const data: Mentah[] = [
  { makloon_user_id: 1, nama_maklon: 'Makloon Contoh Sukamaju', username: 'contoh1', kecamatan: 'Natar', kabupaten: 'Lampung Selatan', jaminan: { id: 1, bentuk_jaminan: 'Bank Garansi No. 0012/BG/2026', jaminan_rp: 100_000_000, kapasitas_total_kg: 10_000 }, gabah_masuk: 8_000, gabah_kembali: 4_000 },
  { makloon_user_id: 2, nama_maklon: 'Makloon Contoh Tani Jaya', username: 'contoh2', kecamatan: 'Trimurjo', kabupaten: 'Lampung Tengah', jaminan: { id: 2, bentuk_jaminan: 'Deposito', jaminan_rp: 50_000_000, kapasitas_total_kg: 5_000 }, gabah_masuk: 9_000, gabah_kembali: 3_500 },
  { makloon_user_id: 3, nama_maklon: 'Makloon Contoh Sinar Padi', username: 'contoh3', kecamatan: 'Metro Barat', kabupaten: 'Kota Metro', jaminan: { id: 3, bentuk_jaminan: null, jaminan_rp: 75_000_000, kapasitas_total_kg: 8_000 }, gabah_masuk: 2_000, gabah_kembali: 2_600 },
  { makloon_user_id: 4, nama_maklon: 'Makloon Contoh Mitra Usaha', username: 'contoh4', kecamatan: 'Pringsewu', kabupaten: 'Pringsewu', jaminan: null, gabah_masuk: 3_000, gabah_kembali: 0 },
]

const keItem = ({ gabah_masuk, gabah_kembali, ...m }: Mentah): JaminanMakloonItem => ({
  ...m,
  pantauan: hitungPantauan(gabah_masuk, gabah_kembali, m.jaminan?.kapasitas_total_kg ?? null),
})

export async function ambilJaminanDummy(q = ''): Promise<JaminanMakloonItem[]> {
  const cari = q.trim().toLowerCase()
  return data.filter((m) => !cari || m.nama_maklon.toLowerCase().includes(cari)).map(keItem)
}

export async function simpanJaminanDummy(p: SimpanJaminanMakloonPayload): Promise<JaminanMakloonItem> {
  const m = data.find((row) => row.makloon_user_id === p.makloon_user_id)
  if (!m) throw new Error('Makloon tidak ditemukan.')
  m.jaminan = { id: m.jaminan?.id ?? m.makloon_user_id, bentuk_jaminan: p.bentuk_jaminan, jaminan_rp: p.jaminan_rp, kapasitas_total_kg: p.kapasitas_total_kg }
  return keItem(m)
}

/** Panel makloon: memakai baris contoh pertama, karena data contoh tidak tahu siapa yang login. */
export async function jaminanSayaDummy(): Promise<JaminanSaya | null> {
  const { jaminan, pantauan } = keItem(data[0])
  if (!jaminan) return null
  return {
    bentuk_jaminan: jaminan.bentuk_jaminan,
    jaminan_rp: jaminan.jaminan_rp,
    kapasitas_total_kg: jaminan.kapasitas_total_kg,
    gabah_masuk_kg: pantauan.gabah_masuk,
    gabah_kembali_kg: pantauan.gabah_kembali,
    gabah_ditangan_kg: pantauan.gabah_ditangan,
    sisa_dapat_diinput_kg: pantauan.sisa_dapat_diinput_kg,
  }
}
