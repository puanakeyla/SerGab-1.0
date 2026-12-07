// Satu sumber pesan galat untuk seluruh web: dipakai halaman (inline), toast global
// (App.tsx: QueryCache/MutationCache), dan ErrorBoundary.

type GalatAxios = {
  isAxiosError?: boolean
  code?: string
  message?: string
  response?: { status?: number; data?: { message?: string; errors?: Record<string, string[]> } }
}

// Pesan bawaan Laravel/Spatie berbahasa Inggris: diganti pesan kita, pesan buatan backend dipertahankan.
const PESAN_BAWAAN = /^(This action is unauthorized|Unauthenticated|Forbidden|Not Found|Server Error|User does not have the right|No query results|The route .* could not be found|CSRF token mismatch|Too Many Attempts)/i

export const statusGalat = (err: unknown) => (err as GalatAxios | null)?.response?.status

/** Pesan khusus untuk galat yang dikenali; null bila tidak ada yang lebih baik dari fallback pemanggil. */
function pesanKhusus(err: unknown): string | null {
  const e = err as GalatAxios | null
  if (!e) return null

  if (!e.response) {
    if (!e.isAxiosError) return e.message || null // galat dari kode kita sendiri, mis. throw new Error('Pilih file')
    if (e.code === 'ECONNABORTED') return 'Server terlalu lama menjawab. Periksa koneksi lalu coba lagi.'
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'Anda sedang offline. Periksa koneksi internet lalu coba lagi.'
    return 'Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi.'
  }

  const { status = 0, data } = e.response
  const validasi = Object.values(data?.errors ?? {})[0]?.[0]
  const dariServer = data?.message && !PESAN_BAWAAN.test(data.message) ? data.message : null

  if (status === 422) return validasi ?? dariServer
  if (status === 401) return 'Sesi Anda sudah berakhir. Silakan masuk kembali.'
  if (status === 403) return dariServer ?? 'Akun Anda tidak punya akses ke data ini. Hubungi admin bila seharusnya punya.'
  if (status === 404) return dariServer ?? 'Data tidak ditemukan atau sudah dihapus.'
  if (status === 409) return dariServer ?? 'Data sudah diubah orang lain. Muat ulang lalu coba lagi.'
  if (status === 419) return 'Sesi keamanan kedaluwarsa. Muat ulang halaman lalu coba lagi.'
  if (status === 429) return 'Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.'
  if (status >= 500) return 'Server sedang bermasalah. Coba lagi beberapa saat lagi.'
  return dariServer
}

/** Pesan yang bisa dibaca pengguna, selalu berisi. */
export function pesanGalat(err: unknown): string {
  return pesanKhusus(err) ?? 'Terjadi kesalahan. Coba lagi.'
}

/** Seperti pesanGalat, dengan fallback per konteks (mis. 'Gagal menyimpan jaminan'). */
export function apiErrorMessage(err: unknown, fallback = 'Terjadi kesalahan. Coba lagi.'): string {
  return pesanKhusus(err) ?? fallback
}
