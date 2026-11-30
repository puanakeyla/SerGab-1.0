// Antrean foto offline (lib/foto.ts). Modul native (kamera, berkas, SQLite) diganti tiruan
// supaya logika antreannya bisa diuji tanpa HP: siapa pemilik foto, kapan berhenti mencoba,
// dan foto mana yang ditandai gagal permanen.
import * as ImagePicker from 'expo-image-picker';
import { api, ApiError } from '@/lib/api';
import { ambilFoto, daftarAntrean, hapusDariAntrean, IzinDitolak, pantauAntrean, simpanLokal, unggah, unggahSemua, type FotoLokal } from '@/lib/foto';

const mockGudang = new Map<string, string>();
jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItem: async (k: string) => mockGudang.get(k) ?? null,
    setItem: async (k: string, v: string) => void mockGudang.set(k, v),
  },
}));

const mockBerkasDihapus: string[] = [];
jest.mock('expo-file-system', () => {
  class File {
    uri: string;
    exists = true;
    constructor(a: { uri: string } | string, nama?: string) {
      this.uri = typeof a === 'string' ? a : `${a.uri}/${nama}`;
    }
    move() {}
    delete() {
      mockBerkasDihapus.push(this.uri);
    }
  }
  class Directory {
    uri = 'file:///dok/foto-antrean';
    exists = true;
    create() {}
  }
  return { File, Directory, Paths: { document: 'file:///dok' } };
});

const mockResize = jest.fn();
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: () => ({
      resize: mockResize,
      renderAsync: async () => ({ saveAsync: async () => ({ uri: 'file:///cache/kompres.jpg' }) }),
    }),
  },
}));

jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(),
  requestMediaLibraryPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

let mockUuid = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `uuid-${++mockUuid}` }));
jest.mock('expo-network', () => ({ addNetworkStateListener: jest.fn(() => ({ remove: jest.fn() })) }));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: jest.fn() }));

const apiMock = api as jest.Mock;
const picker = ImagePicker as jest.Mocked<typeof ImagePicker>;

const foto = (patch: Partial<FotoLokal>): FotoLokal => ({
  id: 'f1',
  uri: 'file:///dok/foto-antrean/f1.jpg',
  transaksiId: '00001/11/2026/TJP',
  jenisFoto: 'foto_gabah',
  dibuatPada: '2026-11-30T00:00:00.000Z',
  pemilik: 1,
  idempotencyKey: 'kunci-f1',
  ...patch,
});
const isiAntrean = (list: FotoLokal[]) => mockGudang.set('antrean_foto', JSON.stringify(list));

beforeEach(() => {
  mockGudang.clear();
  mockBerkasDihapus.length = 0;
  jest.clearAllMocks();
});

describe('ambilFoto', () => {
  test('izin kamera ditolak melempar IzinDitolak (dengan info boleh diminta lagi)', async () => {
    picker.requestCameraPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: false } as never);
    const galat = await ambilFoto('kamera').catch((e) => e);
    expect(galat).toBeInstanceOf(IzinDitolak);
    expect(galat.bisaDimintaLagi).toBe(false);
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
  });

  test('pengguna membatalkan galeri mengembalikan null', async () => {
    picker.requestMediaLibraryPermissionsAsync.mockResolvedValue({ granted: true } as never);
    picker.launchImageLibraryAsync.mockResolvedValue({ canceled: true, assets: null } as never);
    await expect(ambilFoto('galeri')).resolves.toBeNull();
  });
});

describe('simpanLokal', () => {
  test('foto besar diperkecil ke sisi terpanjang 2048px lalu masuk antrean milik user', async () => {
    const asset = { uri: 'file:///kamera.jpg', width: 4000, height: 3000 } as ImagePicker.ImagePickerAsset;
    const hasil = await simpanLokal(asset, '00001/11/2026/TJP', 'foto_gabah', 7);

    expect(mockResize).toHaveBeenCalledWith({ width: 2048 });
    expect(hasil.pemilik).toBe(7);
    expect(hasil.idempotencyKey).toBeTruthy();
    expect(await daftarAntrean(7)).toEqual([hasil]);
  });

  test('foto kecil tidak diperbesar', async () => {
    await simpanLokal({ uri: 'x', width: 800, height: 600 } as ImagePicker.ImagePickerAsset, 'T', 'foto_gabah', 1);
    expect(mockResize).not.toHaveBeenCalled();
  });
});

describe('antrean', () => {
  test('daftarAntrean hanya menampilkan foto milik user itu (HP dipakai bergantian)', async () => {
    isiAntrean([foto({ id: 'a', pemilik: 1 }), foto({ id: 'b', pemilik: 2 })]);
    expect((await daftarAntrean(1)).map((f) => f.id)).toEqual(['a']);
    expect(await daftarAntrean()).toHaveLength(2);
  });

  test('hapusDariAntrean menghapus catatan dan berkasnya, lalu memberi tahu pendengar', async () => {
    isiAntrean([foto({ id: 'a', uri: 'file:///a.jpg' }), foto({ id: 'b' })]);
    const pendengar = jest.fn();
    const berhenti = pantauAntrean(pendengar);

    await hapusDariAntrean('a');
    berhenti();

    expect((await daftarAntrean()).map((f) => f.id)).toEqual(['b']);
    expect(mockBerkasDihapus).toEqual(['file:///a.jpg']);
    expect(pendengar).toHaveBeenCalledTimes(1);
  });
});

describe('unggah', () => {
  test('berhasil: dikirim dengan Idempotency-Key milik foto, lalu keluar dari antrean', async () => {
    isiAntrean([foto({})]);
    apiMock.mockResolvedValue({});

    await unggah(foto({}));

    expect(apiMock).toHaveBeenCalledWith('/transaksi/00001%2F11%2F2026%2FTJP/foto', expect.objectContaining({ method: 'POST', idempotencyKey: 'kunci-f1' }));
    expect(await daftarAntrean()).toEqual([]);
  });

  test('ditolak permanen (422): foto ditandai gagal dan tetap tersimpan', async () => {
    isiAntrean([foto({})]);
    apiMock.mockRejectedValue(new ApiError(422, { errors: { foto: ['Berkas harus JPEG/PNG.'] } }));

    await expect(unggah(foto({}))).rejects.toBeInstanceOf(ApiError);
    expect((await daftarAntrean())[0].gagal).toBe('Berkas harus JPEG/PNG.');
  });

  test('gangguan jaringan: foto tetap di antrean tanpa tanda gagal', async () => {
    isiAntrean([foto({})]);
    apiMock.mockRejectedValue(new TypeError('Network request failed'));

    await expect(unggah(foto({}))).rejects.toThrow();
    expect((await daftarAntrean())[0].gagal).toBeUndefined();
  });
});

describe('unggahSemua', () => {
  test('melewati foto gagal & milik user lain, berhenti saat jaringan putus', async () => {
    isiAntrean([
      foto({ id: 'gagal', gagal: 'ditolak' }),
      foto({ id: 'orang-lain', pemilik: 2 }),
      foto({ id: 'ok' }),
      foto({ id: 'putus' }),
      foto({ id: 'sisa' }),
    ]);
    apiMock.mockResolvedValueOnce({}).mockRejectedValueOnce(new TypeError('offline'));

    await unggahSemua(1);

    expect(apiMock).toHaveBeenCalledTimes(2);
    expect((await daftarAntrean()).map((f) => f.id)).toEqual(['gagal', 'orang-lain', 'putus', 'sisa']);
  });

  test('lanjut ke foto berikutnya bila satu foto ditolak permanen', async () => {
    isiAntrean([foto({ id: 'buruk' }), foto({ id: 'baik' })]);
    apiMock.mockRejectedValueOnce(new ApiError(422, {})).mockResolvedValueOnce({});

    await unggahSemua(1);

    expect(apiMock).toHaveBeenCalledTimes(2);
    expect((await daftarAntrean()).map((f) => f.id)).toEqual(['buruk']);
  });

  test('panggilan bersamaan tidak mengunggah dua kali', async () => {
    isiAntrean([foto({})]);
    apiMock.mockResolvedValue({});

    await Promise.all([unggahSemua(1), unggahSemua(1)]);

    expect(apiMock).toHaveBeenCalledTimes(1);
  });
});
