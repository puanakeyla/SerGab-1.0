import { randomUUID } from 'expo-crypto';

// Emulator Android menjangkau localhost PC lewat 10.0.2.2. HP fisik: isi EXPO_PUBLIC_API_URL
// di mobile/.env dengan IP LAN PC, mis. http://192.168.1.10:8000
export const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:8000';

let token: string | null = null;
let onUnauthorized: () => void = () => {};

export function setToken(value: string | null) {
  token = value;
}

export function setOnUnauthorized(handler: () => void) {
  onUnauthorized = handler;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public data: any,
  ) {
    super(data?.message ?? `HTTP ${status}`);
  }
}

/** Permintaan tidak sampai ke server: sinyal putus/tidak ada, atau server terlalu lama menjawab. */
export class GalatJaringan extends Error {
  constructor(public jenis: 'putus' | 'waktu_habis') {
    super(jenis === 'waktu_habis' ? 'Server terlalu lama menjawab.' : 'Tidak ada koneksi ke server.');
  }
}

// Batas tunggu: sinyal lapangan sering "tersambung tapi diam"; tanpa batas, tombol berputar selamanya.
const BATAS_MS = { json: 30_000, unggah: 120_000 };

type Opsi = Omit<RequestInit, 'body'> & {
  body?: object | FormData;
  /** Kunci tetap untuk satu aksi simpan. Kirim nilai yang SAMA saat mengulang, supaya server bisa menolak duplikat. */
  idempotencyKey?: string;
};

const METODE_SIMPAN = ['POST', 'PUT', 'PATCH', 'DELETE'];

/** Panggil endpoint `/api{path}`. Body objek dikirim sebagai JSON, FormData apa adanya. */
export async function api<T = any>(path: string, { body, headers, idempotencyKey, ...init }: Opsi = {}): Promise<T> {
  const h = new Headers(headers);
  h.set('Accept', 'application/json');
  if (token) h.set('Authorization', `Bearer ${token}`);
  if (METODE_SIMPAN.includes((init.method ?? 'GET').toUpperCase())) {
    h.set('Idempotency-Key', idempotencyKey ?? randomUUID());
  }

  let payload: BodyInit | undefined;
  if (body instanceof FormData) payload = body;
  else if (body) {
    h.set('Content-Type', 'application/json');
    payload = JSON.stringify(body);
  }

  const batal = new AbortController();
  const jam = setTimeout(() => batal.abort(), body instanceof FormData ? BATAS_MS.unggah : BATAS_MS.json);
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/api${path}`, { signal: batal.signal, ...init, headers: h, body: payload });
  } catch (e) {
    if (batal.signal.aborted) throw new GalatJaringan('waktu_habis');
    if (e instanceof TypeError) throw new GalatJaringan('putus');
    throw e;
  } finally {
    clearTimeout(jam);
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);

  if (res.status === 401 && token) onUnauthorized();
  if (!res.ok) throw new ApiError(res.status, data);
  return data as T;
}

// Pesan bawaan Laravel/Spatie berbahasa Inggris diganti; pesan buatan backend dipertahankan.
const PESAN_BAWAAN = /^(This action is unauthorized|Unauthenticated|Forbidden|Not Found|Server Error|User does not have the right|No query results|The route .* could not be found|Too Many Attempts|HTTP \d+)/i;

/** Pesan yang bisa dibaca pengguna; padanan pesanGalat() di frontend web (lib/apiError.ts). */
export function pesanKegagalan(error: unknown): string {
  if (error instanceof GalatJaringan) {
    return error.jenis === 'waktu_habis'
      ? 'Server terlalu lama menjawab. Periksa sinyal lalu coba lagi.'
      : 'Tidak bisa terhubung ke server. Periksa koneksi internet.';
  }
  if (!(error instanceof ApiError)) {
    if (error instanceof TypeError && /network/i.test(error.message)) return 'Tidak bisa terhubung ke server. Periksa koneksi internet.';
    return error instanceof Error && error.message ? error.message : 'Terjadi kesalahan. Coba lagi.';
  }
  const dariServer = error.message && !PESAN_BAWAAN.test(error.message) ? error.message : null;
  if (error.status === 422) {
    const pertama = Object.values(error.data?.errors ?? {})[0] as string[] | undefined;
    return pertama?.[0] ?? dariServer ?? 'Isian belum valid.';
  }
  if (error.status === 401) return 'Sesi Anda sudah berakhir. Silakan masuk kembali.';
  if (error.status === 403) return dariServer ?? 'Akun Anda tidak punya akses ke data ini. Hubungi admin bila seharusnya punya.';
  if (error.status === 404) return dariServer ?? 'Data tidak ditemukan atau sudah dihapus.';
  if (error.status === 409) return dariServer ?? 'Data sudah diubah orang lain. Muat ulang lalu coba lagi.';
  if (error.status === 429) return 'Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.';
  if (error.status >= 500) return 'Server sedang bermasalah. Coba lagi beberapa saat lagi.';
  return dariServer ?? 'Terjadi kesalahan. Coba lagi.';
}
