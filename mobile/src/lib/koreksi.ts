// Koreksi data terkunci + jatah koreksi per petugas (KF-12). Sama dengan web frontend/src/lib/koreksi.ts.
// ponytail: DATA CONTOH di memori karena backend-nya belum ada. Begitu endpoint dibuat, ganti badan
// ambilJatah/kirimKoreksi dengan api('/me') → user.kuota_koreksi dan
// api(`/pengolahan-gabah/${id}/koreksi`, { method: 'PATCH', body: { ...field, alasan } }).

export const KOREKSI_DATA_CONTOH = true;

/** Role → data tahap miliknya yang boleh dikoreksi (PengolahanStageService::DATA). */
export const DATA_MILIK: Record<string, 'hgl' | 'lhpk'> = { gudang: 'hgl', ub_jastasma: 'lhpk' };

const AWAL_CONTOH = 3;
const jatah = new Map<number, number>();

export async function ambilJatah(userId: number) {
  return jatah.get(userId) ?? AWAL_CONTOH;
}

/** Satu koreksi tersimpan = jatah berkurang satu. Mengembalikan sisa jatah. */
export async function kirimKoreksi(userId: number, alasan: string) {
  if (alasan.trim().length < 5) throw new Error('Alasan koreksi minimal 5 karakter.');
  const sisa = await ambilJatah(userId);
  if (sisa <= 0) throw new Error('Jatah koreksi habis. Minta Admin menambah jatah Anda.');
  jatah.set(userId, sisa - 1);
  return sisa - 1;
}
