# SERGAB — Dokumentasi Endpoint REST API

Rujukan seluruh endpoint backend (`backend/routes/api.php`) untuk tim web dan mobile.
Detail body dan aturan transisi modul Pengolahan Gabah ada di
[pengolahan-gabah-kontrak-api.md](pengolahan-gabah-kontrak-api.md); dokumen ini adalah
daftar lengkapnya dan aturan umum yang berlaku untuk semua modul.

Daftar ini bisa dicocokkan ulang dengan `php artisan route:list --path=api --except-vendor`.

## 1. Konvensi umum

| Hal | Ketentuan |
|---|---|
| Base URL | `{API_URL}/api` |
| Format | JSON. Upload foto memakai `multipart/form-data` (field `foto`, JPEG/PNG, maks. 5 MB) |
| Auth web | Cookie Sanctum (SPA): `GET /sanctum/csrf-cookie` lalu `POST /api/login` tanpa `device_name` |
| Auth mobile | `POST /api/login` dengan `device_name` ⇒ `token`; kirim `Authorization: Bearer <token>` |
| Akun nonaktif | Diperiksa di setiap request. Akun yang dinonaktifkan langsung mendapat 401 |
| Idempotensi | `POST/PUT/PATCH/DELETE` boleh mengirim `Idempotency-Key: <uuid>` (mobile selalu mengirimnya). Key yang sama dengan request yang sama ⇒ respons pertama dikembalikan |
| Satu objek | `{ "data": { ... } }` |
| Daftar berhalaman | `{ "data": [...], "links": {...}, "meta": { "current_page", "per_page", "total", "last_page", "from", "to" } }`, query `page` & `per_page` (maks. 100) |
| Tanggal | `YYYY-MM-DD`; waktu ISO-8601 |

## 2. Format galat (seragam)

Semua galat di `/api/*` selalu JSON, juga ketika klien tidak mengirim header
`Accept: application/json`:

```json
{ "message": "Pesan untuk pengguna", "errors": { "nama_field": ["Pesan per field"] } }
```

`errors` hanya ada pada galat validasi. Klien cukup menampilkan `message`, dan
`errors[field][0]` di bawah input yang bersangkutan.

| Status | Kapan | Contoh `message` |
|---|---|---|
| 401 | Belum login, token tidak sah, atau akun dinonaktifkan | `Unauthenticated.` / `Akun Anda sudah dinonaktifkan.` |
| 403 | Peran tidak berwenang atas endpoint atau data | `Anda tidak berwenang mengakses halaman ini.` |
| 404 | Data atau endpoint tidak ditemukan | `Data tidak ditemukan.` / `Endpoint tidak ditemukan.` |
| 405 | Method tidak didukung oleh path tersebut | `Metode tidak diizinkan untuk endpoint ini.` |
| 422 | Validasi gagal, perpindahan status di luar alur, data terkunci, nomor ganda | `The username field is required.` + `errors` |
| 429 | Batas laju terlampaui (login 5/menit per username+IP, upload 40/menit), atau request ber-Idempotency-Key sama masih diproses | `Too Many Attempts.` + header `Retry-After` |
| 500 | Galat tak terduga di server (detail hanya tampil saat `APP_DEBUG=true`) | `Terjadi kesalahan pada server.` |

Login dengan username/password salah atau akun nonaktif menghasilkan **422**
(`errors.username`), bukan 401.

## 3. Daftar endpoint

Kolom **Peran** = middleware `role:`. "semua" = semua pengguna yang sudah login. Beberapa
endpoint masih memeriksa kepemilikan data di controller (mis. hanya transaksi yang ditangani
pengguna itu).

### 3.1 Autentikasi & akun sendiri

| Method | Path | Peran | Keterangan |
|---|---|---|---|
| POST | `/login` | publik | Body `{username, password, device_name?}`. Ada `device_name` ⇒ `{user, token}` (mobile); tanpa ⇒ `{user}` + sesi cookie (web). Throttle 5/menit |
| POST | `/logout` | semua | Mobile: token dicabut. Web: sesi diakhiri. 204 |
| GET | `/me` | semua | Profil + `akses` (menu web/mobile dan daftar `aksi` sesuai peran) |
| GET | `/notifikasi` | semua | Notifikasi milik pengguna |
| PATCH | `/notifikasi/{id}/read` | semua | Tandai satu notifikasi dibaca |
| PATCH | `/notifikasi/read-all` | semua | Tandai semua dibaca |
| GET | `/foto/{media}` | publik (signed URL) | Stream foto lewat URL bertanda tangan berumur pendek, didapat dari endpoint foto lain |

### 3.2 Pilihan & dasbor

| Method | Path | Peran | Keterangan |
|---|---|---|---|
| GET | `/makloon-options` | semua | Daftar makloon aktif untuk dropdown |
| GET | `/gudang-options` | gudang, ub_jastasma, operasi, pengadaan, admin | Daftar gudang aktif |
| GET | `/dashboard/ringkasan` | semua | Angka ringkasan dasbor sesuai peran |

### 3.3 Transaksi Serap Gabah (TJP/MPP)

| Method | Path | Peran | Keterangan |
|---|---|---|---|
| GET | `/transaksi` | semua | Daftar transaksi yang terlihat oleh peran |
| GET | `/transaksi/rekap` | jemput_pangan, makloon, ub_jastasma, pengadaan, keuangan, admin | Rekap transaksi terkunci |
| GET | `/transaksi/{id}` | semua | Detail transaksi |
| POST | `/transaksi` | jemput_pangan, makloon (admin ditolak di service) | Buat transaksi; skema TJP/MPP ditentukan dari peran |
| PATCH | `/transaksi/{id}/jemput-pangan` | jemput_pangan, admin | Isi data tahap Jemput Pangan (`aksi`: `draft` / `submit`) |
| PATCH | `/transaksi/{id}/makloon` | makloon, admin | Isi data tahap Makloon; kuantum melebihi sisa kapasitas jaminan ⇒ 422 |
| PATCH | `/transaksi/{id}/makloon-terima` | makloon, admin | Makloon menerima kiriman |
| PATCH | `/transaksi/{id}/ub-jastasma` | ub_jastasma, admin | Isi data tahap UB Jastasma |
| POST | `/transaksi/{id}/terima` | aktor tahap berikutnya | Terima & kunci data tahap sebelumnya |
| POST | `/transaksi/{id}/tolak` | aktor tahap berikutnya | Tolak dengan catatan; data kembali ke tahap sebelumnya |
| PATCH | `/transaksi/{id}/admin-rekap` | admin, atau pengguna yang akses editnya dibuka admin | Perbaiki data terkunci (hanya blok milik perannya) |
| DELETE | `/transaksi/{id}` | admin | Hapus transaksi (tercatat di audit log) |
| GET | `/transaksi/{id}/foto` | semua (disaring per izin) | Daftar foto yang tersedia |
| GET | `/transaksi/{id}/foto/{jenis}` | semua (disaring per izin) | `{url}` signed URL; query `conversion=thumb`, `download=1` |
| POST | `/transaksi/{id}/foto` | sesuai tahap | Unggah foto (`jenis_foto`, `foto`). Throttle 40/menit |
| DELETE | `/transaksi/{id}/foto/{jenis}` | admin | Hapus foto |

### 3.4 Pengadaan & Keuangan (PO)

| Method | Path | Peran | Keterangan |
|---|---|---|---|
| POST | `/pengadaan/gabungkan-po` | pengadaan, admin | Gabungkan transaksi menjadi PO (`transaksi_ids`) |
| GET | `/po` | pengadaan, keuangan, admin | Daftar PO |
| GET | `/po/{id}` | pengadaan, keuangan, admin | Detail PO |
| PATCH | `/po/{id}` | pengadaan, admin | Ubah data PO |
| PATCH | `/po/{id}/anggota` | pengadaan, admin | Ubah transaksi anggota PO |
| PATCH | `/po/{id}/in` | pengadaan, admin | Isi No. IN per item |
| PATCH | `/po/{id}/spp` | pengadaan, admin | Simpan No. SPP dan kirim ke Keuangan |
| PATCH | `/po/{id}/pembayaran` | keuangan, admin | Catat pembayaran |
| POST | `/po/{id}/terima` | pengadaan, keuangan, admin | Setujui PO |
| POST | `/po/{id}/tolak` | pengadaan, keuangan, admin | Tolak PO dengan alasan |
| GET | `/po/{id}/foto` | pengadaan, keuangan, admin | Daftar foto PO |
| POST | `/po/{id}/foto` | pengadaan, admin | Unggah foto PO; PO diterima/dibatalkan ⇒ 422 |
| DELETE | `/po/{id}/foto/{jenis}` | pengadaan, admin | Hapus foto PO |

### 3.5 Pengolahan Gabah & MO

Detail body dan aturan transisi: [pengolahan-gabah-kontrak-api.md](pengolahan-gabah-kontrak-api.md) bagian 3.2–3.3.

| Method | Path | Peran | Keterangan |
|---|---|---|---|
| GET | `/pengolahan-gabah` | gudang, ub_jastasma, operasi, pengadaan, admin | Daftar + filter; tiap item membawa `aksi_tersedia` |
| GET | `/pengolahan-gabah/{id}` | gudang, ub_jastasma, operasi, pengadaan, admin | Detail |
| POST | `/pengolahan-gabah` | gudang, ub_jastasma | Buat (`gudang_id`); alur GDG/UBJ dari peran pembuat |
| PATCH | `/pengolahan-gabah/{id}/hgl` | gudang | Simpan draft / kirim data HGL |
| PATCH | `/pengolahan-gabah/{id}/lhpk` | ub_jastasma | Simpan draft / kirim data LHPK |
| POST | `/pengolahan-gabah/{id}/foto` | gudang, ub_jastasma | Foto nota timbang / LHPK. Throttle 40/menit |
| POST | `/pengolahan-gabah/{id}/terima` | gudang, ub_jastasma, operasi, pengadaan | Terima data tahap sebelumnya |
| POST | `/pengolahan-gabah/{id}/tolak` | gudang, ub_jastasma, operasi, pengadaan | Tolak dengan `alasan` |
| PATCH | `/pengolahan-gabah/{id}/koreksi` | gudang, ub_jastasma | Koreksi data terkunci + `alasan`; jatah `kuota_koreksi` habis ⇒ 422 |
| GET | `/mo/kandidat?makloon_user_id=` | operasi | Pengolahan yang bisa digabung ke MO |
| POST | `/mo` | operasi | Buat MO `{no_mo, makloon_user_id, no_tm_ada?, no_tm_gudang?, pengolahan_gabah_ids[]}` |
| POST | `/mo/{id}/kirim` | operasi | Kirim MO ke Pengadaan |
| GET | `/mo/{id}` | operasi, pengadaan, admin | Detail MO |
| POST | `/mo/{id}/terima` | pengadaan | `{tanggal_out, no_out?}`; `no_out` kosong ⇒ diterbitkan sistem |

### 3.6 Jaminan Makloon

| Method | Path | Peran | Keterangan |
|---|---|---|---|
| GET | `/operasi/jaminan-makloon` | operasi | Daftar jaminan & kapasitas per makloon |
| POST | `/operasi/jaminan-makloon` | operasi | Simpan/menimpa jaminan satu makloon |
| GET | `/jaminan-saya` | makloon | Jaminan milik makloon yang login |

### 3.7 Monitoring & laporan

| Method | Path | Peran | Keterangan |
|---|---|---|---|
| GET | `/monitoring/sebaran-tahap` | semua | Sebaran transaksi per tahap |
| GET | `/monitoring/makloon` | admin | Perbandingan volume antar-makloon |
| GET | `/monitoring/rekap-makloon` | admin | Neraca gabah per makloon |
| GET | `/pengolahan-gabah/monitoring/ringkasan` | admin | `{total, menunggu_review, ditolak, selesai, dibatalkan}` |
| GET | `/pengolahan-gabah/monitoring/sebaran-tahap` | admin | `[{alur, current_stage, jumlah}]` |
| GET | `/pengolahan-gabah/monitoring/tren-bulanan?tahun=` | admin | Tren per bulan |

### 3.8 Administrasi (semua: peran admin)

| Method | Path | Keterangan |
|---|---|---|
| GET | `/admin/roles` | Daftar peran + `menu_web`, `menu_mobile`, `aksi` tiap peran |
| GET | `/admin/users` | Filter `q`, `role`, `status` (`aktif`/`nonaktif`/`semua`, bawaan `aktif`), `per_page`. Membawa `hitung.per_role` & `hitung.nonaktif` |
| POST | `/admin/users` | `{username, password, password_confirmation, role_id, nama_maklon?, kecamatan?, kabupaten?}`. Username: huruf, angka, `-`, `_`. `nama_maklon` wajib untuk peran makloon |
| GET | `/admin/users/{id}` | Detail user |
| PATCH | `/admin/users/{id}` | Ubah sebagian field. Ganti peran ⇒ akses edit & jatah koreksi dikosongkan, token mobile dicabut |
| PATCH | `/admin/users/{id}/reset-password` | `{password, password_confirmation}`; token mobile user dicabut. 204 |
| PATCH | `/admin/users/{id}/deactivate` | Nonaktifkan + cabut token |
| DELETE | `/admin/users/{id}` | Sama dengan nonaktifkan (baris user dipertahankan demi riwayat) |
| PATCH | `/admin/users/{id}/akses-edit` | `{buka: bool}` dan/atau `{kuota_koreksi: 0-99}` |
| POST | `/admin/users/import-makloon` | Upload `file` CSV/XLSX (maks. 2 MB) ⇒ `{created, updated, errors[], default_password}` |
| GET/POST | `/admin/gudang` | Daftar / tambah gudang |
| GET/PATCH/DELETE | `/admin/gudang/{id}` | Detail / ubah / hapus (gudang yang sudah dipakai ⇒ 422, nonaktifkan saja) |
| GET | `/admin/audit-logs` | Filter `q`, `aksi`, `role`, `user_id`, `transaksi_id`, `pengolahan_gabah_id`, `mo_id`, `modul` (`transaksi`/`pengolahan`/`admin`/`akun`), `dari`/`tanggal_dari`, `sampai`/`tanggal_sampai`, `per_page` |

Admin tidak dapat menonaktifkan, menghapus, atau mengganti peran akunnya sendiri (422).
