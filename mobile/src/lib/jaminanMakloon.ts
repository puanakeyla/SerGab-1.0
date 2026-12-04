// Jaminan makloon: kontrak sama dengan API Konekto Bulog (dan dengan frontend web,
// frontend/src/hooks/useJaminanMakloon.ts).
// ponytail: DATA CONTOH di memori karena backend-nya belum ada. Begitu endpoint dibuat, ganti badan
// ambilJaminan/simpanJaminan/jaminanSaya dengan api('/operasi/jaminan-makloon') & api('/jaminan-saya').

export type JaminanMakloonItem = {
  makloon_user_id: number;
  nama_maklon: string;
  username: string;
  kecamatan: string | null;
  kabupaten: string | null;
  jaminan: null | { id: number; bentuk_jaminan: string | null; jaminan_rp: number; kapasitas_total_kg: number };
  pantauan: { gabah_masuk: number; gabah_kembali: number; gabah_ditangan: number; sisa_dapat_diinput_kg: number; melewati_batas: boolean };
};
export type SimpanJaminan = { makloon_user_id: number; bentuk_jaminan: string | null; jaminan_rp: number; kapasitas_total_kg: number };

export const DATA_CONTOH = true;

/** di tangan = Gabah Sudah IN − Estimasi Gabah (≥ 0); sisa = kapasitas − di tangan (≥ 0). */
export function hitungPantauan(masuk: number, kembali: number, kapasitas: number | null): JaminanMakloonItem['pantauan'] {
  const ditangan = Math.max(0, masuk - kembali);
  return {
    gabah_masuk: masuk,
    gabah_kembali: kembali,
    gabah_ditangan: ditangan,
    sisa_dapat_diinput_kg: kapasitas === null ? 0 : Math.max(0, kapasitas - ditangan),
    melewati_batas: kapasitas === null ? false : ditangan > kapasitas,
  };
}

type Mentah = Omit<JaminanMakloonItem, 'pantauan'> & { masuk: number; kembali: number };
const data: Mentah[] = [
  { makloon_user_id: 1, nama_maklon: 'Makloon Contoh Sukamaju', username: 'contoh1', kecamatan: 'Natar', kabupaten: 'Lampung Selatan', jaminan: { id: 1, bentuk_jaminan: 'Bank Garansi No. 0012/BG/2026', jaminan_rp: 100_000_000, kapasitas_total_kg: 10_000 }, masuk: 8_000, kembali: 4_000 },
  { makloon_user_id: 2, nama_maklon: 'Makloon Contoh Tani Jaya', username: 'contoh2', kecamatan: 'Trimurjo', kabupaten: 'Lampung Tengah', jaminan: { id: 2, bentuk_jaminan: 'Deposito', jaminan_rp: 50_000_000, kapasitas_total_kg: 5_000 }, masuk: 9_000, kembali: 3_500 },
  { makloon_user_id: 3, nama_maklon: 'Makloon Contoh Sinar Padi', username: 'contoh3', kecamatan: 'Metro Barat', kabupaten: 'Kota Metro', jaminan: { id: 3, bentuk_jaminan: null, jaminan_rp: 75_000_000, kapasitas_total_kg: 8_000 }, masuk: 2_000, kembali: 2_600 },
  { makloon_user_id: 4, nama_maklon: 'Makloon Contoh Mitra Usaha', username: 'contoh4', kecamatan: 'Pringsewu', kabupaten: 'Pringsewu', jaminan: null, masuk: 3_000, kembali: 0 },
];

const keItem = ({ masuk, kembali, ...m }: Mentah): JaminanMakloonItem => ({ ...m, pantauan: hitungPantauan(masuk, kembali, m.jaminan?.kapasitas_total_kg ?? null) });

export async function ambilJaminan(): Promise<JaminanMakloonItem[]> {
  return data.map(keItem);
}

export async function simpanJaminan(p: SimpanJaminan): Promise<JaminanMakloonItem> {
  const m = data.find((row) => row.makloon_user_id === p.makloon_user_id);
  if (!m) throw new Error('Makloon tidak ditemukan.');
  m.jaminan = { id: m.jaminan?.id ?? m.makloon_user_id, bentuk_jaminan: p.bentuk_jaminan, jaminan_rp: p.jaminan_rp, kapasitas_total_kg: p.kapasitas_total_kg };
  return keItem(m);
}

/** Panel makloon: baris contoh pertama, karena data contoh tidak tahu siapa yang login. */
export async function jaminanSaya(): Promise<JaminanMakloonItem | null> {
  const item = keItem(data[0]);
  return item.jaminan ? item : null;
}

export const kgTeks = (v: number) => `${Math.round(v).toLocaleString('id-ID')} kg`;
export const rpTeks = (v: number) => `Rp ${Math.round(v).toLocaleString('id-ID')}`;
