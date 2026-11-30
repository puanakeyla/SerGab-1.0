// Dijalankan Vitest sebelum setiap berkas tes (vite.config.ts -> test.setupFiles).
// Matcher DOM (toBeInTheDocument, toBeDisabled, ...) dipasang ke `expect` global, bukan lewat
// '@testing-library/jest-dom/vitest' yang meng-import 'vitest' sendiri (lihat catatan `globals`
// di vite.config.ts). Pembersihan DOM antar-tes dilakukan otomatis oleh Testing Library.
import * as matchers from '@testing-library/jest-dom/matchers'

expect.extend(matchers)

// Semua permintaan HTTP lewat instance axios di src/lib/api.ts. Instance itu diganti tiruan
// supaya tes tidak butuh server Laravel; tiap tes mengatur jawabannya lewat tests/server.ts.
vi.mock('../src/lib/api', async (importOriginal) => {
  const asli = await importOriginal<typeof import('../src/lib/api')>()
  const { apiTiruan } = await import('./server')
  return { ...asli, default: apiTiruan }
})

afterEach(() => vi.clearAllMocks())
