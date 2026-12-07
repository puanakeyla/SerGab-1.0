// Koreksi data terkunci + jatah koreksi per petugas (KF-12). Sama dengan web
// frontend/src/hooks/useKoreksi.ts: jatah dari /me, koreksi lewat PATCH /pengolahan-gabah/{id}/koreksi.
import { api } from './api';

/** Role → data tahap miliknya yang boleh dikoreksi (PengolahanStageService::DATA). */
export const DATA_MILIK: Record<string, 'hgl' | 'lhpk'> = { gudang: 'hgl', ub_jastasma: 'lhpk' };

export async function ambilJatah() {
  return (await api<{ user: { kuota_koreksi?: number } }>('/me')).user.kuota_koreksi ?? 0;
}

/** Field koreksi wajib lengkap (sama dengan form tahap) + alasan. Mengembalikan sisa jatah. */
export async function kirimKoreksi(pengolahanId: number, body: Record<string, unknown>, alasan: string) {
  const res = await api<{ kuota_koreksi: number }>(`/pengolahan-gabah/${pengolahanId}/koreksi`, { method: 'PATCH', body: { ...body, alasan: alasan.trim() } });
  return res.kuota_koreksi;
}
