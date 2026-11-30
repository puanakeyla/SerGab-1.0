// Draft lokal form Pengolahan Gabah: per user & per pengolahan, dan foto yang berkasnya
// sudah hilang tidak dipulihkan.
import { bacaDraft, hapusBerkas, hapusDraft, simpanDraft } from '@/lib/draftPengolahan';

const mockGudang = new Map<string, string>();
jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItem: async (k: string) => mockGudang.get(k) ?? null,
    setItem: async (k: string, v: string) => void mockGudang.set(k, v),
    removeItem: async (k: string) => void mockGudang.delete(k),
  },
}));

const mockAda = new Set<string>();
jest.mock('expo-file-system', () => ({
  File: class {
    uri: string;
    constructor(u: string) {
      this.uri = u;
    }
    get exists() {
      return mockAda.has(this.uri);
    }
    delete() {
      mockAda.delete(this.uri);
    }
  },
}));

const FOTO = 'file:///dok/foto-draft/a.jpg';
const draft = { form: { plat_mobil: 'B 8882 ZY', hgl_kg: '1500' }, foto: FOTO };

beforeEach(() => {
  mockGudang.clear();
  mockAda.clear();
});

test('draft dipulihkan hanya untuk user & pengolahan yang sama', async () => {
  mockAda.add(FOTO);
  await simpanDraft(1, 7, draft);

  expect(await bacaDraft(2, 7)).toBeNull();
  expect(await bacaDraft(1, 8)).toBeNull();
  expect(await bacaDraft(1, 7)).toEqual(draft);
});

test('foto yang berkasnya sudah hilang tidak dipulihkan', async () => {
  await simpanDraft(1, 7, draft);
  expect((await bacaDraft(1, 7))?.foto).toBeNull();
});

test('hapusDraft membuang draft beserta berkas fotonya', async () => {
  mockAda.add(FOTO);
  await simpanDraft(1, 7, draft);
  await hapusDraft(1, 7);
  expect(await bacaDraft(1, 7)).toBeNull();
  expect(mockAda.has(FOTO)).toBe(false);
  hapusBerkas(null);
});
