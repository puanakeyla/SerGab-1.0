// Koreksi data terkunci + jatah koreksi per petugas (KF-12, kontrak API #9 & #35).
// ponytail: DATA CONTOH di memori karena backend-nya belum ada (hilang saat reload). Begitu endpoint
// dibuat, ganti badan ambilJatah/aturJatah/kirimKoreksi dengan:
//   GET /api/me → user.kuota_koreksi
//   PATCH /api/admin/users/{id}/akses-edit { kuota_koreksi }
//   PATCH /api/pengolahan-gabah/{id}/koreksi { ...field, alasan } (422 errors.kuota_koreksi bila habis)

export const KOREKSI_DATA_CONTOH = true
export const JATAH_MAKS = 99

/** Role → data tahap miliknya yang boleh dikoreksi (PengolahanStageService::DATA). */
export const DATA_MILIK: Record<string, 'hgl' | 'lhpk'> = { gudang: 'hgl', ub_jastasma: 'lhpk' }

/** Isian admin "0".."99" → angka; selain itu null. */
export function jatahValid(teks: string): number | null {
  return /^\d{1,2}$/.test(teks.trim()) ? Number(teks) : null
}

const AWAL_CONTOH = 3
const jatah = new Map<number, number>()

export async function ambilJatah(userId: number) {
  return jatah.get(userId) ?? AWAL_CONTOH
}

export async function aturJatah(userId: number, n: number) {
  if (!Number.isInteger(n) || n < 0 || n > JATAH_MAKS) throw new Error(`Jatah koreksi harus 0-${JATAH_MAKS}.`)
  jatah.set(userId, n)
  return n
}

/** Satu koreksi tersimpan = jatah berkurang satu. Mengembalikan sisa jatah. */
export async function kirimKoreksi(userId: number, alasan: string) {
  if (alasan.trim().length < 5) throw new Error('Alasan koreksi minimal 5 karakter.')
  const sisa = await ambilJatah(userId)
  if (sisa <= 0) throw new Error('Jatah koreksi habis. Minta Admin menambah jatah Anda.')
  jatah.set(userId, sisa - 1)
  return sisa - 1
}
