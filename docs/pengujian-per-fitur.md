# Pengujian per Fitur: Web dan Mobile

Dokumen ini mencatat pengujian dua fitur SerGab Lampung di kedua klien:

1. **Autentikasi & Dasbor Per Peran (KF-01)**
2. **Akses Per Peran & Validasi Status**

Hasil yang tercatat berasal dari eksekusi tanggal 30 November 2026. Rincian setup dan seluruh kasus uji aplikasi mobile ada di [pengujian-unit-mobile.md](pengujian-unit-mobile.md).

## 1. Alat yang digunakan

Web dan mobile memakai *test runner* yang berbeda karena cara build-nya berbeda. Prinsip pengujiannya sama, yaitu Testing Library: komponen diuji dari sudut pandang pengguna (mencari tombol berdasarkan teksnya, mengetik di field berdasarkan labelnya).

| | Web (`frontend/`) | Mobile (`mobile/`) |
|---|---|---|
| Kerangka aplikasi | React 19 + Vite 8 | React Native 0.88 + Expo SDK 58 |
| *Test runner* | **Vitest 5** (runner bawaan ekosistem Vite, API mirip Jest) | **Jest 30** dengan *preset* `jest-expo` |
| Pustaka uji komponen | **React Testing Library 16** + `@testing-library/user-event` | **React Native Testing Library 14** |
| Lingkungan DOM | `jsdom` (DOM tiruan di Node.js) | *Renderer* React Native tiruan (`test-renderer`) |
| Matcher tambahan | `@testing-library/jest-dom` (`toBeInTheDocument`, `toBeDisabled`, …) | Bawaan RNTL (`toBeOnTheScreen`, `toBeDisabled`, …) |
| Tiruan API | Instance axios `src/lib/api.ts` diganti `tests/server.ts` | `fetch` / `@/lib/api` diganti `jest.fn()` |

Mengapa web tidak memakai Jest: proyek web dibangun dengan Vite. Vitest memakai konfigurasi dan transformasi yang sama dengan `vite.config.ts` (alias, JSX, TypeScript), jadi tidak perlu konfigurasi Babel terpisah seperti kalau memakai Jest.

### Dokumentasi resmi (rujukan)

- Vitest, *Getting Started*: https://vitest.dev/guide/
- Vitest, *Mocking*: https://vitest.dev/guide/mocking
- React Testing Library: https://testing-library.com/docs/react-testing-library/intro/
- user-event: https://testing-library.com/docs/user-event/intro
- jest-dom: https://github.com/testing-library/jest-dom
- Expo, *Unit testing with Jest*: https://docs.expo.dev/develop/unit-testing/
- React Native Testing Library: https://callstack.github.io/react-native-testing-library/docs/start/quick-start

## 2. Cara menjalankan (di terminal)

### Web

```bash
cd frontend
npm test                                # semua tes web (Vitest)
npx vitest run autentikasi-dasbor       # fitur 1 saja
npx vitest run akses-status             # fitur 2 saja
npm run test:watch                      # mode pantau: jalan ulang otomatis saat kode berubah
npm run test:coverage                   # dengan laporan coverage
```

### Mobile

```bash
cd mobile
npm test                                # semua tes mobile (Jest)
npx jest auth login index api           # fitur 1 saja
npx jest peran layout tahap detail      # fitur 2 saja
npm run test:coverage                   # dengan laporan coverage
```

Argumen setelah `npx jest` / `npx vitest run` adalah potongan nama berkas tes. Hanya berkas yang namanya cocok yang dijalankan.

## 3. Konfigurasi web

Konfigurasi ada di blok `test` pada `frontend/vite.config.ts`:

```ts
test: {
  environment: 'jsdom',
  globals: true,
  include: ['tests/**/*.test.{ts,tsx}'],
  setupFiles: ['tests/setup.ts'],
}
```

| Berkas | Fungsi |
|---|---|
| `tests/setup.ts` | Memasang matcher jest-dom dan mengganti instance axios dengan server tiruan |
| `tests/server.ts` | Server API tiruan: tiap tes mendaftarkan jawaban per `"METODE /path"`, lalu memeriksa permintaan yang terkirim |
| `tests/helpers.tsx` | `bukaAplikasi(url)` merakit router, React Query, dan AuthProvider yang sama dengan `App.tsx`. `loginSebagai(role)` menyiapkan respons `/api/me` lengkap dengan `akses` persis seperti keluaran backend |
| `tests/tsconfig.json`, `tests/vitest.d.ts` | Tipe TypeScript untuk berkas tes |

**Catatan Windows.** Opsi `globals: true` dipakai sehingga berkas tes tidak perlu `import … from 'vitest'`. Terminal VS Code di Windows sering membuka folder dengan huruf drive kecil (`c:\…`), padahal Node memakai `C:\…`. Akibatnya modul `vitest` yang di-import termuat dua kali dan semua tes gagal dengan pesan *"Vitest failed to find the current suite"*. Dengan `globals`, masalah itu tidak terjadi dari terminal mana pun.

## 4. Kasus uji

Semua kasus uji di bawah ini **lulus**.

### 4.1 Fitur 1: Autentikasi & Dasbor Per Peran

**Web** (`frontend/tests/autentikasi-dasbor.test.tsx`, 10 tes)

| ID | Skenario | Hasil yang diharapkan |
|---|---|---|
| W1-01 | Belum login, membuka `/dashboard` | Diarahkan ke halaman login |
| W1-02 | Login dengan kredensial benar | Ambil CSRF cookie, kirim username & password ke `/api/login`, lalu masuk ke dasbor |
| W1-03 | Login dengan kredensial salah | Pesan "Username atau password salah." tampil; tetap di halaman login |
| W1-04 | Menekan Keluar | `/api/logout` dipanggil dan pengguna kembali ke halaman login |
| W1-05 | Navbar Makloon | Hanya "Buat MPP" dan "Rekap Data" |
| W1-06 | Navbar Admin | "Kelola User", "Monitoring", "Rekap Data", "Audit Log"; tanpa menu buat transaksi |
| W1-07 | Navbar UB Jastasma | Hanya "Rekap Data" |
| W1-08 | Dasbor role operasional (Jemput Pangan) | Kartu antrean kerja: Total antrean 10, Perlu dicek 2, Ditolak 3; tanpa kartu rekap |
| W1-09 | Dasbor Admin | Kartu rekap seluruh transaksi (Total transaksi 120, Selesai 85); tanpa kartu antrean |
| W1-10 | Sumber angka dasbor | Angka diminta dari `/api/dashboard/ringkasan`, bukan dihitung di browser |

**Mobile** (32 tes)

| Berkas tes | Yang diuji |
|---|---|
| `__tests__/lib/auth.test.tsx` | Memulihkan sesi dari token tersimpan, login menyimpan token di SecureStore, logout menghapus token walau offline (UT-33 s.d. UT-38) |
| `__tests__/app/login.test.tsx` | Tombol Masuk aktif setelah form terisi, username di-*trim*, pesan galat login (KT-04 s.d. KT-06) |
| `__tests__/app/index.test.tsx` | Dasbor per peran: menu dari backend, angka antrean, kartu rekap Admin, tombol Buat Transaksi sesuai aksi (KT-07 s.d. KT-11) |
| `__tests__/lib/api.test.ts` | Token Bearer, sesi dibersihkan otomatis saat server membalas 401, pesan galat (UT-15 s.d. UT-28) |

### 4.2 Fitur 2: Akses Per Peran & Validasi Status

**Web** (`frontend/tests/akses-status.test.tsx`, 17 tes)

| ID | Skenario | Hasil yang diharapkan |
|---|---|---|
| W2-01 s.d. W2-05 | Role membuka halaman yang bukan haknya: Makloon → Kelola User & Monitoring, Jemput Pangan → Buat MPP, Keuangan → Pengadaan, UB Jastasma → Audit Log | Dikembalikan ke dasbor |
| W2-06 | Admin membuka Kelola User | Halaman terbuka |
| W2-07 | UB Jastasma membuka Rekap Data (diizinkan backend) | Halaman terbuka dan data rekap diminta ke server |
| W2-08 | Data Jemput Pangan `menunggu_review`, dibuka Makloon (peninjau) | Tombol "Tolak" dan "Terima & Lanjutkan" tampil |
| W2-09 | Data yang sama dibuka Jemput Pangan (pengirim) | Tidak bisa mengubah maupun menerima datanya sendiri |
| W2-10 | Data yang sama dibuka UB Jastasma (bukan perannya) | Hanya melihat, tanpa tombol aksi |
| W2-11 | Data Jemput Pangan `diterima` | Tahap terkunci; Makloon lanjut mengisi tahapnya ("Kirim ke UB Jastasma") |
| W2-12 | Data Jemput Pangan `draft` | Pemilik tahap mendapat form isian ("Kirim ke Makloon") |
| W2-13 | Data Jemput Pangan `ditolak` | Kembali ke pemiliknya untuk diperbaiki; catatan penolakan tampil |
| W2-14 | Transaksi `selesai` | Tidak ada tombol aksi untuk siapa pun |
| W2-15 | Menekan Terima | Dialog konfirmasi tampil lebih dulu; `/terima` baru dikirim setelah dikonfirmasi |
| W2-16 | Menekan Tolak | "Kirim Penolakan" nonaktif sampai catatan diisi; catatan ikut terkirim ke `/tolak` |
| W2-17 | Tolak dibatalkan | Tidak ada permintaan yang dikirim |

**Mobile** (29 tes)

| Berkas tes | Yang diuji |
|---|---|
| `__tests__/lib/peran.test.ts` | Akses layar & tombol mengikuti `akses` dari backend; tanpa login tidak ada akses (UT-11 s.d. UT-14) |
| `__tests__/app/layout.test.tsx` | Penjaga layar: belum login diarahkan ke login; layar Antrean hanya untuk role yang diberi menu itu (KT-01 s.d. KT-03) |
| `__tests__/lib/tahap.test.ts` | Validasi status per tahap: `isi`/`periksa`/`lihat`/`web` sesuai status `draft`, `menunggu_review`, `diterima`, `ditolak`, dan transaksi selesai (UT-01 s.d. UT-10) |
| `__tests__/app/detail.test.tsx` | Panel sesuai giliran; Terima dikonfirmasi lalu dikirim; Tolak wajib diberi catatan (KT-17 s.d. KT-22) |

## 5. Hasil

| Platform | Fitur 1 | Fitur 2 | Seluruh tes |
|---|---|---|---|
| Web | 10/10 lulus | 17/17 lulus | 27/27 lulus |
| Mobile | 32/32 lulus | 29/29 lulus | 84/84 lulus |

### 5.1 Validasi efektivitas tes

Untuk memastikan tes benar-benar mendeteksi kesalahan, logika aplikasi sengaja dirusak sementara:

| Platform | Logika yang dirusak | Tes yang gagal |
|---|---|---|
| Web | Penjaga halaman mengizinkan semua role; semua role dianggap aktor tahap | 7 dari 27 |
| Mobile | Penjaga layar mengabaikan menu backend; pemeriksaan aktor tahap dihapus | 8 dari 84 |

Setelah kode dipulihkan, semua tes kembali lulus.

### 5.2 Temuan cacat

Pengujian W1-04 (logout) menemukan cacat di web. Setelah menekan **Keluar**, sesi di server memang berakhir, tetapi tampilan tetap di dasbor seolah masih login. Penyebabnya, kode memanggil `queryClient.setQueryData(['me'], undefined)`, sedangkan React Query v5 mengabaikan pemanggilan dengan nilai `undefined`. Perbaikannya, data pengguna di-*set* ke `null` (`src/hooks/useAuth.tsx`). Setelah perbaikan, W1-04 lulus.

## 6. Batasan

- **Tanpa server sungguhan.** Respons server ditiru, sehingga kesesuaian dengan backend sungguhan dijamin oleh tes PHPUnit di `backend/tests/` (misalnya `AksesPeranTest`, `AuthTest`). Tes web dan mobile memastikan klien menampilkan menu dan tombol sesuai data `akses` yang dikirim backend.
- **Bukan pengujian end-to-end.** Alur di browser atau HP sungguhan (cookie Sanctum, kamera) tidak tercakup.
