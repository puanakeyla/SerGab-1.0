// Jaminan makloon: kontrak App\Http\Controllers\Api\JaminanMakloonController (sama dengan web
// frontend/src/hooks/useJaminanMakloon.ts). Pantauan plafon dihitung server.
import { api } from './api';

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
export type JaminanSaya = Pick<JaminanMakloonItem, 'jaminan' | 'pantauan'>;

type JaminanSayaApi = {
  bentuk_jaminan: string | null;
  jaminan_rp: number | string;
  kapasitas_total_kg: number | string;
  gabah_masuk_kg: number;
  gabah_kembali_kg: number;
  gabah_ditangan_kg: number;
  sisa_dapat_diinput_kg: number;
};

export async function ambilJaminan(): Promise<JaminanMakloonItem[]> {
  return (await api<{ data: JaminanMakloonItem[] }>('/operasi/jaminan-makloon')).data;
}

export async function simpanJaminan(p: SimpanJaminan) {
  return (await api<{ data: NonNullable<JaminanMakloonItem['jaminan']> }>('/operasi/jaminan-makloon', { method: 'POST', body: p })).data;
}

/** Panel makloon: aturan jaminannya sendiri, dibentuk sama dengan baris daftar Operasi. */
export async function jaminanSaya(): Promise<JaminanSaya | null> {
  const d = (await api<{ data: JaminanSayaApi | null }>('/jaminan-saya')).data;
  if (!d) return null;
  const kapasitas = Number(d.kapasitas_total_kg);
  return {
    jaminan: { id: 0, bentuk_jaminan: d.bentuk_jaminan, jaminan_rp: Number(d.jaminan_rp), kapasitas_total_kg: kapasitas },
    pantauan: {
      gabah_masuk: d.gabah_masuk_kg,
      gabah_kembali: d.gabah_kembali_kg,
      gabah_ditangan: d.gabah_ditangan_kg,
      sisa_dapat_diinput_kg: d.sisa_dapat_diinput_kg,
      melewati_batas: d.gabah_ditangan_kg > kapasitas,
    },
  };
}

export const kgTeks = (v: number) => `${Math.round(v).toLocaleString('id-ID')} kg`;
export const rpTeks = (v: number) => `Rp ${Math.round(v).toLocaleString('id-ID')}`;
