# Pengujian Unit Aplikasi Mobile SerGab Lampung

Dokumen ini mencatat pengujian unit dan komponen pada aplikasi mobile SerGab Lampung (folder `mobile/`): alat yang dipakai, cara menjalankannya, daftar kasus uji, dan hasilnya. Hasil yang tercatat berasal dari eksekusi tanggal 30 November 2026.

## 1. Tujuan dan ruang lingkup

Pengujian bertujuan memastikan setiap unit kode di aplikasi mobile berperilaku sesuai kebutuhan, tanpa perlu menjalankan HP, kamera, atau server sungguhan. Ada dua tingkat pengujian:

| Tingkat | Yang diuji | Contoh |
|---|---|---|
| **Unit** (fungsi & hook) | Logika murni di `src/lib/` | Siapa boleh mengisi atau memeriksa tahap, konversi isian form, antrean foto offline, klien HTTP |
| **Komponen** (layar) | Tampilan & interaksi di `src/app/` dan `src/components/` | Tombol nonaktif sampai form terisi, menu sesuai peran, dialog konfirmasi Terima/Tolak |

Di luar ruang lingkup dokumen ini:
- **Backend (API Laravel).** Diuji terpisah dengan PHPUnit di `backend/tests/`.
- **Pengujian end-to-end di perangkat nyata.** Contohnya kamera sungguhan atau jaringan seluler sungguhan.

## 2. Alat yang digunakan

| Alat | Versi | Fungsi |
|---|---|---|
| Jest | 30.5 | *Test runner*: menjalankan tes, menyediakan `expect`, *mock*, dan laporan *coverage* |
| jest-expo | 58.0 | *Preset* Jest resmi Expo; menyiapkan transformasi kode dan *mock* modul native Expo SDK 58 |
| React Native Testing Library (RNTL) | 14.1 | Me-*render* komponen dan berinteraksi dengannya seperti pengguna (menekan tombol, mengetik) |
| test-renderer | 1.3 | *Peer dependency* RNTL 14; pengganti `react-test-renderer` yang tidak mendukung React 19 |
| expo-router/testing-library | (bawaan expo-router 58) | `renderRouter` untuk menguji navigasi dan penjaga layar |
| @types/jest | 30.0 | Tipe TypeScript untuk Jest |

### Dokumentasi resmi (rujukan)

- Expo, *Unit testing with Jest*: https://docs.expo.dev/develop/unit-testing/
- Expo Router, *Testing configuration*: https://docs.expo.dev/router/reference/testing/
- React Native Testing Library, *Quick Start*: https://callstack.github.io/react-native-testing-library/docs/start/quick-start
- React Native Testing Library, *Jest Matchers*: https://callstack.github.io/react-native-testing-library/docs/api/jest-matchers
- Jest, *Getting Started*: https://jestjs.io/docs/getting-started
- Jest, *Mock Functions*: https://jestjs.io/docs/mock-functions

## 3. Konfigurasi

Paket dipasang sesuai panduan Expo dan RNTL:

```bash
npx expo install jest-expo jest @types/jest @testing-library/react-native -- --dev
npm install -D test-renderer
```

Konfigurasi Jest ada di `mobile/package.json`:

```json
"jest": {
  "preset": "jest-expo",
  "testTimeout": 20000,
  "moduleNameMapper": { "^@/(.*)$": "<rootDir>/src/$1" },
  "collectCoverageFrom": ["src/**/*.{ts,tsx}", "!src/theme.ts"]
}
```

Arti setiap bagian:
- `preset: jest-expo` adalah *preset* resmi Expo untuk Jest.
- `moduleNameMapper` membuat alias impor `@/…` (misalnya `@/lib/api`) bisa dipakai di dalam tes.
- `testTimeout` dinaikkan dari bawaan 5 detik menjadi 20 detik. Saat banyak suite berjalan paralel bersama laporan *coverage*, laptop pengembang bisa melewati batas bawaan.
- `collectCoverageFrom` mengukur *coverage* seluruh kode sumber, kecuali `theme.ts` yang hanya berisi konstanta warna.

Di `tsconfig.json`, `"types": ["jest"]` ditambahkan agar `describe`, `test`, dan `expect` dikenali TypeScript (sesuai panduan Expo). Berkas tes diletakkan di `mobile/__tests__/`, bukan di `src/app/`. Alasannya, Expo Router menganggap setiap berkas di `src/app/` sebagai layar.

## 4. Cara menjalankan

Semua perintah dijalankan dari folder `mobile/`:

```bash
npm test                     # jalankan semua tes
npm run test:coverage        # jalankan tes + laporan coverage (HTML di mobile/coverage/)
npx jest __tests__/lib       # hanya tes unit lib
npx jest -t "Tolak"          # hanya tes yang namanya mengandung "Tolak"
npx jest --watch             # jalankan ulang otomatis setiap ada perubahan
```

## 5. Strategi pengujian

1. **Pengujian dari sudut pandang pengguna.** Elemen dicari berdasarkan apa yang dilihat pengguna, bukan struktur internal komponen. Contohnya `getByRole('button', { name: 'Masuk' })`, `getByLabelText('Username')`, dan `getByText(...)`. Ini sesuai prinsip RNTL, sehingga tes tidak rusak hanya karena tata letak berubah.
2. **Isolasi dengan *mock*.** Modul yang bergantung pada perangkat atau jaringan diganti tiruan (`jest.mock`), sehingga yang diuji hanya logika aplikasi:

   | Modul asli | Diganti dengan | Alasan |
   |---|---|---|
   | `fetch` / `@/lib/api` | Fungsi tiruan yang mengembalikan respons buatan | Tidak bergantung pada server dan jaringan |
   | `expo-secure-store` | Fungsi tiruan | Penyimpanan token aman hanya ada di HP |
   | `expo-sqlite/kv-store` | `Map` di memori | Antrean foto bisa diperiksa isinya secara langsung |
   | `expo-file-system`, `expo-image-manipulator`, `expo-image-picker` | Kelas/fungsi tiruan | Kamera dan berkas hanya ada di HP |
   | `expo-crypto` | `randomUUID` dengan nilai tetap | Nilai Idempotency-Key bisa diperiksa |
   | `expo-router` | `router.push` tiruan | Navigasi bisa diperiksa tanpa membuka layar baru |

3. **Pola AAA** (*Arrange–Act–Assert*): setiap tes menyiapkan data, melakukan satu aksi, lalu memeriksa hasilnya.
4. **Dialog konfirmasi.** `Alert.alert` dipantau dengan `jest.spyOn`. Tombol di dalam dialog (misalnya "Terima") ditekan dengan memanggil `onPress`-nya, dibungkus `act()` agar pembaruan tampilan selesai sebelum diperiksa.

## 6. Daftar kasus uji

Semua kasus uji di bawah ini **lulus** (84 dari 84).

### 6.1 Unit: alur tahap (`__tests__/lib/tahap.test.ts`, menguji `src/lib/tahap.ts`)

| ID | Skenario | Hasil yang diharapkan |
|---|---|---|
| UT-01 | Transaksi TJP baru dibuka Jemput Pangan dan role lain | Jemput Pangan mendapat mode `isi`; role lain `lihat` |
| UT-02 | Jemput Pangan sudah mengirim data | Makloon mendapat mode `periksa` atas data Jemput Pangan; Jemput Pangan tidak bisa mengubah |
| UT-03 | Data Jemput Pangan diterima, lalu Makloon mengirim | Makloon `isi` (termasuk saat draft); setelah dikirim jadi `lihat`, UB Jastasma `periksa` |
| UT-04 | Data ditolak tahap berikutnya | Pengisi kembali ke mode `isi` untuk memperbaiki |
| UT-05 | Skema MPP: Makloon Kirim lalu Makloon Terima (aktor sama) | Makloon `periksa`, lalu `isi` dengan endpoint `makloon-terima` |
| UT-06 | Tahap Pengadaan/Keuangan | Pengadaan memeriksa UB di mobile; pekerjaan PO diarahkan ke web (mode `web`) |
| UT-07 | Transaksi selesai, tahap tidak dikenal, atau role admin | Mode `lihat` |
| UT-08 | Konversi isian form ke payload API | Koma desimal jadi titik (`12,5` → `12.5`), titik ribuan dibuang (`1.500` → `1500`), isian kosong tidak dikirim, spasi di-*trim* |
| UT-09 | Pemeriksaan field kosong sebelum Kirim | Field yang kosong atau hanya berisi spasi terdaftar sebagai kurang |
| UT-10 | Urutan tahap kedua skema | TJP dan MPP sama-sama berakhir di Keuangan |

### 6.2 Unit: menu & tombol per peran (`__tests__/lib/peran.test.ts`, menguji `src/lib/peran.ts`)

| ID | Skenario | Hasil yang diharapkan |
|---|---|---|
| UT-11 | Akses layar mengikuti menu dari backend | Makloon boleh membuka `/transaksi`; admin tidak boleh, tetapi boleh `/foto` |
| UT-12 | Akses tombol mengikuti daftar `aksi` dari backend | `transaksi.buat` diizinkan untuk Jemput Pangan; `foto.hapus` tidak |
| UT-13 | Belum login | Tidak ada layar maupun tombol yang diizinkan |
| UT-14 | Label peran | `ub_jastasma` → "UB Jastasma"; role tak dikenal tetap terbaca ("role baru") |

### 6.3 Unit: klien HTTP (`__tests__/lib/api.test.ts`, menguji `src/lib/api.ts`)

| ID | Skenario | Hasil yang diharapkan |
|---|---|---|
| UT-15 | Permintaan GET | URL `{BASE_URL}/api{path}`, header `Accept: application/json`, tanpa Idempotency-Key dan tanpa token |
| UT-16 | Sudah login | Token dikirim sebagai `Authorization: Bearer …` |
| UT-17 | Permintaan POST dengan body objek | Body dikirim sebagai JSON dan diberi Idempotency-Key acak |
| UT-18 | Idempotency-Key diberikan pemanggil | Kunci yang sama dipakai apa adanya (untuk percobaan ulang tanpa data ganda) |
| UT-19 | Respons 204 | Mengembalikan `null` |
| UT-20 | Respons gagal (mis. 422) | Melempar `ApiError` beserta status dan pesannya |
| UT-21 | Respons 401 saat punya token | Fungsi pembersih sesi dipanggil (pengguna dikeluarkan) |
| UT-22 | Respons 401 tanpa token (login gagal) | Fungsi pembersih sesi tidak dipanggil |
| UT-23 s.d. UT-28 | Pesan galat untuk pengguna: 422, 403, 401, 500, 404, jaringan putus | Masing-masing diubah menjadi pesan berbahasa Indonesia yang bisa dipahami pengguna |

### 6.4 Unit: hook pengambil data (`__tests__/lib/useApi.test.tsx`, menguji `src/lib/useApi.ts`)

| ID | Skenario | Hasil yang diharapkan |
|---|---|---|
| UT-29 | Memuat data dari path | `loading` menjadi `false`, data terisi, tidak ada galat |
| UT-30 | Server galat | Galat diubah menjadi pesan untuk pengguna |
| UT-31 | Path `null` | API tidak dipanggil |
| UT-32 | Muat ulang (tarik untuk menyegarkan) | Data diganti dengan respons terbaru |

### 6.5 Unit: autentikasi (`__tests__/lib/auth.test.tsx`, menguji `src/lib/auth.tsx`)

| ID | Skenario | Hasil yang diharapkan |
|---|---|---|
| UT-33 | Aplikasi dibuka tanpa token tersimpan | Selesai memuat dalam keadaan belum login, tanpa memanggil server |
| UT-34 | Aplikasi dibuka dengan token tersimpan | Sesi dipulihkan lewat `/me` |
| UT-35 | Token tersimpan tetapi `/me` gagal | Tetap di layar login, token dibuang |
| UT-36 | Login | Mengirim `device_name`, menyimpan token di SecureStore, data user tersedia |
| UT-37 | Logout saat server tidak terjangkau | Token tetap dihapus dari HP dan user keluar |
| UT-38 | `useAuth` dipakai di luar `AuthProvider` | Melempar galat yang jelas |

### 6.6 Unit: antrean foto offline (`__tests__/lib/foto.test.ts`, menguji `src/lib/foto.ts`)

| ID | Skenario | Hasil yang diharapkan |
|---|---|---|
| UT-39 | Izin kamera ditolak permanen | Melempar `IzinDitolak` dengan info tidak bisa diminta lagi; kamera tidak dibuka |
| UT-40 | Pengguna membatalkan pemilihan galeri | Mengembalikan `null` |
| UT-41 | Foto 4000×3000 disimpan | Diperkecil ke sisi terpanjang 2048 px, masuk antrean atas nama user yang memotret |
| UT-42 | Foto kecil disimpan | Tidak diperbesar |
| UT-43 | HP dipakai bergantian | Antrean hanya menampilkan foto milik user yang sedang login |
| UT-44 | Foto dihapus dari antrean | Catatan dan berkasnya terhapus; pemantau antrean diberi tahu |
| UT-45 | Unggah berhasil | Dikirim dengan Idempotency-Key milik foto, lalu keluar dari antrean |
| UT-46 | Unggah ditolak permanen (422) | Foto ditandai gagal beserta alasannya dan tetap tersimpan |
| UT-47 | Unggah gagal karena jaringan | Foto tetap di antrean tanpa tanda gagal (dicoba lagi nanti) |
| UT-48 | Unggah semua antrean | Melewati foto bertanda gagal dan milik user lain; berhenti saat jaringan putus |
| UT-49 | Satu foto ditolak permanen di tengah antrean | Proses lanjut ke foto berikutnya |
| UT-50 | Unggah dipicu dua kali bersamaan | Setiap foto hanya diunggah sekali |

### 6.7 Komponen: navigasi & penjaga layar (`__tests__/app/layout.test.tsx`, menguji `src/app/_layout.tsx`)

| ID | Skenario | Hasil yang diharapkan |
|---|---|---|
| KT-01 | Belum login membuka `/transaksi` | Diarahkan ke layar login; antrean unggah tidak berjalan |
| KT-02 | Menu dari backend memuat `/transaksi` | Layar antrean terbuka; antrean unggah berjalan untuk user tersebut |
| KT-03 | Menu dari backend tidak memuat `/transaksi` (admin) | Layar antrean tertutup; antrean unggah tidak berjalan |

### 6.8 Komponen: layar Login (`__tests__/app/login.test.tsx`)

| ID | Skenario | Hasil yang diharapkan |
|---|---|---|
| KT-04 | Form masih kosong | Tombol Masuk nonaktif; aktif setelah username & password diisi |
| KT-05 | Menekan Masuk | `login` dipanggil dengan username yang sudah di-*trim* |
| KT-06 | Login gagal | Pesan dari server tampil; tombol bisa ditekan lagi |

### 6.9 Komponen: Dasbor (`__tests__/app/index.test.tsx`)

| ID | Skenario | Hasil yang diharapkan |
|---|---|---|
| KT-07 | Login sebagai Jemput Pangan | Menu lapangan, angka antrean, dan tombol "Buat Transaksi TJP" tampil |
| KT-08 | Login sebagai Admin | Hanya menu yang dikirim backend; rekap tampil; tanpa antrean dan tanpa tombol buat |
| KT-09 | Backend tidak memberi aksi `transaksi.buat` | Tombol Buat Transaksi tidak tampil |
| KT-10 | Kartu "Perlu diperbaiki" ditekan | Membuka daftar transaksi dengan filter `ditolak` |
| KT-11 | Tombol Buat Transaksi ditekan | Dialog konfirmasi tampil; setelah disetujui, transaksi dibuat dan detailnya dibuka |

### 6.10 Komponen: Antrean Transaksi (`__tests__/app/transaksi.test.tsx`)

| ID | Skenario | Hasil yang diharapkan |
|---|---|---|
| KT-12 | Daftar dari server | Nomor transaksi, skema, tahap, badge kerjaan, dan jumlah total tampil |
| KT-13 | Filter kerjaan dari URL | Ikut dikirim ke server; pesan kosong tampil bila tidak ada data |
| KT-14 | Chip filter ditekan | Parameter `kerjaan` berganti |
| KT-15 | Baris transaksi ditekan | Detail transaksi dibuka |
| KT-16 | Server menolak (403) | Pesan galat tampil |

### 6.11 Komponen: Detail Transaksi (`__tests__/app/detail.test.tsx`)

| ID | Skenario | Hasil yang diharapkan |
|---|---|---|
| KT-17 | Giliran pengisi | Form tahapnya muncul |
| KT-18 | Bukan giliran user | Hanya informasi tahap saat ini; tanpa form dan tanpa tombol Terima |
| KT-19 | Tahap level PO (Keuangan) | Diarahkan ke versi web |
| KT-20 | Terima data tahap sebelumnya | Jumlah dokumen tampil; dialog konfirmasi muncul; dikirim dengan Idempotency-Key |
| KT-21 | Tolak data | Tombol Tolak nonaktif sampai catatan diisi; catatan dikirim setelah di-*trim* |
| KT-22 | Riwayat tahap ditolak | Status "Ditolak" dan catatan penolakan tampil |

### 6.12 Komponen: Form Tahap (`__tests__/components/FormTahap.test.tsx`)

| ID | Skenario | Hasil yang diharapkan |
|---|---|---|
| KT-23 | Draft belum pernah disimpan | Tombol Kirim & Kamera nonaktif; ada petunjuk "Simpan draft dulu" |
| KT-24 | Simpan draft | PATCH dikirim dengan isian yang sudah dikonversi (`14,5` → `14.5`) |
| KT-25 | Kirim saat belum lengkap | Muncul daftar field dan foto yang kurang; server tidak dipanggil |
| KT-26 | Kirim saat lengkap | Dialog konfirmasi; dikirim sebagai `submit` dengan Idempotency-Key tetap |
| KT-27 | Foto masih di antrean HP | Status foto "Menunggu diunggah" |
| KT-28 | Data pernah ditolak | Catatan penolakan tampil |

### 6.13 Komponen: Foto & Antrean Unggah (`__tests__/app/foto.test.tsx`)

| ID | Skenario | Hasil yang diharapkan |
|---|---|---|
| KT-29 | ID transaksi belum diisi | Antrean kosong; tombol Kamera nonaktif sampai ID diisi |
| KT-30 | Foto diambil dari galeri | Disimpan lokal atas nama user (ID di-*trim*), lalu langsung dicoba unggah |
| KT-31 | Izin ditolak permanen | Dialog menawarkan "Buka Pengaturan" |
| KT-32 | Antrean berisi foto yang ditolak server | Alasan penolakan tampil; tombol Hapus menghapus foto |
| KT-33 | Unggah manual gagal | Pengguna diberi tahu bahwa foto tetap tersimpan di HP |
| KT-34 | HP offline | Keterangan "foto terunggah otomatis saat koneksi pulih" tampil |

## 7. Hasil pengujian

```
Test Suites: 13 passed, 13 total
Tests:       84 passed, 84 total
```

### 7.1 Cakupan kode (*code coverage*)

| Berkas | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
| app/_layout.tsx | 83,33% | 83,33% | 100% | 83,33% |
| app/detail.tsx | 82,97% | 85,71% | 77,77% | 86,04% |
| app/foto.tsx | 92,85% | 77,77% | 92,85% | 94,87% |
| app/index.tsx | 95,45% | 86,36% | 100% | 95,45% |
| app/login.tsx | 100% | 92,30% | 100% | 100% |
| app/transaksi.tsx | 89,47% | 72,97% | 76,92% | 90,62% |
| components/FormTahap.tsx | 67,74% | 59,22% | 57,89% | 70% |
| lib/api.ts | 94,73% | 97,43% | 71,42% | 100% |
| lib/auth.tsx | 96,55% | 100% | 88,88% | 100% |
| lib/foto.ts | 79,54% | 63,63% | 73,33% | 81,69% |
| lib/kabupaten.ts | 100% | 100% | 100% | 100% |
| lib/peran.ts | 100% | 100% | 100% | 100% |
| lib/tahap.ts | 97,22% | 92,50% | 100% | 100% |
| lib/useApi.ts | 100% | 100% | 100% | 100% |
| **Total** | **85,59%** | **77,40%** | **77,12%** | **87,86%** |

Bagian yang belum tercakup:
- **FormTahap.tsx**: pemilihan kabupaten dan makloon (komponen `Pilihan`/`PilihMakloon`), serta alur tambah foto dari dalam form.
- **foto.ts**, baris 179–195: hook `useUnggahOtomatis`, yaitu pemicu unggah saat koneksi pulih atau aplikasi dibuka kembali. Fungsi unggah yang dipanggilnya (`unggahSemua`) sudah diuji di UT-48 s.d. UT-50.

### 7.2 Validasi efektivitas tes

Untuk memastikan tes benar-benar mendeteksi kesalahan (bukan sekadar lulus), dua bagian logika sengaja dirusak sementara:

1. `bolehHalaman` di `peran.ts` dibuat selalu mengizinkan, seolah menu dari backend diabaikan.
2. Pemeriksaan "hanya aktor tahap yang boleh bertindak" di `aksiUntuk` (`tahap.ts`) dihapus.

Hasilnya, **8 tes gagal** dan menunjuk langsung ke kesalahan tersebut. Setelah kode dipulihkan, seluruh 84 tes kembali lulus.

## 8. Batasan

- **Modul native diganti tiruan.** Kamera, berkas, dan SQLite tidak benar-benar dijalankan. Perilaku di perangkat nyata (izin Android, ukuran berkas asli, sinyal lapangan) tetap perlu diuji manual atau dengan pengujian end-to-end.
- **Tidak terhubung ke server.** Kesesuaian kontrak antara mobile dan backend dijamin oleh tes PHPUnit di backend. Contohnya isi `user.akses` dan aturan validasi.
- **Batas waktu per tes.** Batas waktu dinaikkan menjadi 20 detik karena tes komponen pertama kali berjalan lambat saat Jest masih menyiapkan *cache* transformasi.
