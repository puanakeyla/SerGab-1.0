// Server API tiruan: tiap tes mendaftarkan jawaban per "METODE /path", lalu memeriksa
// permintaan yang terkirim lewat apiTiruan.get/post/... (vi.fn).

type Jawaban = unknown | ((body?: unknown) => unknown)
const rute = new Map<string, Jawaban>()

/** Galat ala axios supaya kode aplikasi (error.response.status/data) membacanya seperti aslinya. */
export function galat(status: number, data: unknown = {}) {
  return Object.assign(new Error(`HTTP ${status}`), { response: { status, data } })
}

/** Daftarkan jawaban, mis. jawab('GET /api/me', { user }) atau jawab('POST /api/login', galat(422)). */
export function jawab(kunci: string, isi: Jawaban) {
  rute.set(kunci, isi)
}

export function resetServer() {
  rute.clear()
}

// Endpoint yang selalu dipanggil layout (notifikasi, daftar kosong) tidak perlu didaftarkan satu-satu.
const BAWAAN = { data: [], unread_count: 0, meta: { current_page: 1, last_page: 1, per_page: 25, total: 0 } }

function tangani(metode: string) {
  return vi.fn(async (url: string, body?: unknown) => {
    const isi = rute.get(`${metode} ${url}`)
    if (isi === undefined) {
      if (metode === 'GET') return { data: BAWAAN }
      return { data: {} }
    }
    const hasil = typeof isi === 'function' ? (isi as (b?: unknown) => unknown)(body) : isi
    if (hasil instanceof Error) throw hasil
    return { data: hasil }
  })
}

export const apiTiruan = {
  get: tangani('GET'),
  post: tangani('POST'),
  patch: tangani('PATCH'),
  put: tangani('PUT'),
  delete: tangani('DELETE'),
}
