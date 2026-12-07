// Koreksi data terkunci + jatah koreksi per petugas (KF-12, kontrak API #9 & #35).
// Jatah petugas: GET /api/me → user.kuota_koreksi; admin mengatur lewat
// PATCH /api/admin/users/{id}/akses-edit { kuota_koreksi }.

export const JATAH_MAKS = 99

/** Role → data tahap miliknya yang boleh dikoreksi (PengolahanStageService::DATA). */
export const DATA_MILIK: Record<string, 'hgl' | 'lhpk'> = { gudang: 'hgl', ub_jastasma: 'lhpk' }

/** Isian admin "0".."99" → angka; selain itu null. */
export function jatahValid(teks: string): number | null {
  return /^\d{1,2}$/.test(teks.trim()) ? Number(teks) : null
}
