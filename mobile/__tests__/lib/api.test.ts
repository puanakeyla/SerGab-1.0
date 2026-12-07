// Klien HTTP (lib/api.ts): header, token, Idempotency-Key, dan pesan galat untuk pengguna.
import { api, ApiError, BASE_URL, GalatJaringan, pesanKegagalan, setOnUnauthorized, setToken } from '@/lib/api';

jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid-acak' }));

const balas = (status: number, body: unknown = {}) =>
  (globalThis.fetch as jest.Mock).mockResolvedValueOnce({ status, ok: status < 400, json: async () => body });

const permintaanTerakhir = () => {
  const [url, init] = (globalThis.fetch as jest.Mock).mock.calls.at(-1);
  return { url, init, headers: init.headers as Headers };
};

beforeEach(() => {
  globalThis.fetch = jest.fn();
  setToken(null);
  setOnUnauthorized(() => {});
});

describe('api()', () => {
  test('GET ke /api{path} dengan Accept JSON, tanpa Idempotency-Key', async () => {
    balas(200, { ok: 1 });
    await expect(api('/me')).resolves.toEqual({ ok: 1 });

    const { url, headers } = permintaanTerakhir();
    expect(url).toBe(`${BASE_URL}/api/me`);
    expect(headers.get('Accept')).toBe('application/json');
    expect(headers.get('Idempotency-Key')).toBeNull();
    expect(headers.get('Authorization')).toBeNull();
  });

  test('token dikirim sebagai Bearer', async () => {
    setToken('abc');
    balas(200);
    await api('/me');
    expect(permintaanTerakhir().headers.get('Authorization')).toBe('Bearer abc');
  });

  test('POST: body objek jadi JSON dan diberi Idempotency-Key acak', async () => {
    balas(201);
    await api('/transaksi', { method: 'POST', body: { a: 1 } });

    const { init, headers } = permintaanTerakhir();
    expect(init.body).toBe('{"a":1}');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('Idempotency-Key')).toBe('uuid-acak');
  });

  test('Idempotency-Key yang diberikan dipakai apa adanya (untuk percobaan ulang)', async () => {
    balas(200);
    await api('/x', { method: 'PATCH', idempotencyKey: 'kunci-tetap' });
    expect(permintaanTerakhir().headers.get('Idempotency-Key')).toBe('kunci-tetap');
  });

  test('respons 204 mengembalikan null', async () => {
    balas(204);
    await expect(api('/logout', { method: 'POST' })).resolves.toBeNull();
  });

  test('status gagal melempar ApiError beserta datanya', async () => {
    balas(422, { message: 'Tidak valid' });
    const galat = await api('/x').catch((e) => e);
    expect(galat).toBeInstanceOf(ApiError);
    expect(galat.status).toBe(422);
    expect(galat.message).toBe('Tidak valid');
  });

  test('401 saat punya token memanggil onUnauthorized (sesi dibersihkan)', async () => {
    const keluar = jest.fn();
    setOnUnauthorized(keluar);
    setToken('kedaluwarsa');
    balas(401);
    await expect(api('/me')).rejects.toBeInstanceOf(ApiError);
    expect(keluar).toHaveBeenCalledTimes(1);
  });

  test('fetch gagal (sinyal putus) jadi GalatJaringan, bisa dikenali antrean unggah', async () => {
    (globalThis.fetch as jest.Mock).mockRejectedValueOnce(new TypeError('Network request failed'));
    await expect(api('/me')).rejects.toMatchObject({ jenis: 'putus' });
  });

  test('server diam melewati batas waktu jadi GalatJaringan waktu_habis', async () => {
    jest.useFakeTimers();
    (globalThis.fetch as jest.Mock).mockImplementationOnce((_url, init: RequestInit) => new Promise((_ok, gagal) => {
      init.signal!.addEventListener('abort', () => gagal(new Error('Aborted')));
    }));
    const janji = api('/me');
    jest.advanceTimersByTime(30_000);
    await expect(janji).rejects.toMatchObject({ jenis: 'waktu_habis' });
    jest.useRealTimers();
  });

  test('401 tanpa token (mis. login gagal) tidak memanggil onUnauthorized', async () => {
    const keluar = jest.fn();
    setOnUnauthorized(keluar);
    balas(401);
    await api('/login').catch(() => {});
    expect(keluar).not.toHaveBeenCalled();
  });
});

describe('pesanKegagalan()', () => {
  test.each([
    ['422 validasi', new ApiError(422, { errors: { username: ['Username atau password salah.'] } }), 'Username atau password salah.'],
    ['403', new ApiError(403, {}), 'Akun Anda tidak punya akses ke data ini. Hubungi admin bila seharusnya punya.'],
    ['401', new ApiError(401, {}), 'Sesi Anda sudah berakhir. Silakan masuk kembali.'],
    ['500', new ApiError(500, {}), 'Server sedang bermasalah. Coba lagi beberapa saat lagi.'],
    ['404', new ApiError(404, { message: 'Tidak ditemukan' }), 'Tidak ditemukan'],
    ['jaringan putus', new TypeError('Network request failed'), 'Tidak bisa terhubung ke server. Periksa koneksi internet.'],
    ['403 bawaan Laravel', new ApiError(403, { message: 'This action is unauthorized.' }), 'Akun Anda tidak punya akses ke data ini. Hubungi admin bila seharusnya punya.'],
    ['403 pesan backend', new ApiError(403, { message: 'Hanya Operasi yang boleh.' }), 'Hanya Operasi yang boleh.'],
    ['404 bawaan Laravel', new ApiError(404, { message: 'No query results for model.' }), 'Data tidak ditemukan atau sudah dihapus.'],
    ['429', new ApiError(429, {}), 'Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.'],
    ['waktu habis', new GalatJaringan('waktu_habis'), 'Server terlalu lama menjawab. Periksa sinyal lalu coba lagi.'],
    ['galat kode sendiri', new Error('Izin kamera ditolak.'), 'Izin kamera ditolak.'],
  ])('%s', (_nama, galat, pesan) => {
    expect(pesanKegagalan(galat)).toBe(pesan);
  });
});
