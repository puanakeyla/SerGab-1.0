<?php

namespace App\Support;

/**
 * Menu & tombol per peran, dikirim ke web dan mobile lewat /login & /me (kunci `akses`) supaya
 * kedua klien tidak menyimpan tabel role sendiri-sendiri. Ini HANYA penentu tampilan: otorisasi
 * sebenarnya tetap middleware `role:` di routes/api.php dan penjaga di controller -- jaga agar
 * daftar di sini selaras dengannya (AksesPeranTest memeriksa yang bisa dicek otomatis).
 */
class AksesPeran
{
    /** Halaman web terproteksi + label menunya. Urutan = urutan menu di navbar. */
    private const WEB = [
        '/transaksi/baru' => ['label' => 'Buat Transaksi', 'roles' => ['jemput_pangan', 'admin']],
        '/transaksi/baru-mpp' => ['label' => 'Buat MPP', 'roles' => ['makloon', 'admin']],
        '/pengadaan' => ['label' => 'Pengadaan', 'roles' => ['pengadaan', 'admin']],
        '/keuangan' => ['label' => 'Keuangan', 'roles' => ['keuangan', 'admin']],
        '/admin/users' => ['label' => 'Kelola User', 'roles' => ['admin']],
        '/monitoring' => ['label' => 'Monitoring', 'roles' => ['admin']],
        '/rekap' => ['label' => 'Rekap Data', 'roles' => ['jemput_pangan', 'makloon', 'ub_jastasma', 'pengadaan', 'keuangan', 'admin']],
        // Baca GET /pengolahan-gabah, jadi perannya selaras dengan menu Pengolahan Gabah.
        '/rekap-pengolahan' => ['label' => 'Rekap Pengolahan', 'roles' => ['gudang', 'ub_jastasma', 'operasi', 'pengadaan', 'admin']],
        '/admin/audit-logs' => ['label' => 'Audit Log', 'roles' => ['admin']],
        '/admin/gudang' => ['label' => 'Data Gudang', 'roles' => ['admin']],
        '/pengolahan-gabah' => ['label' => 'Pengolahan Gabah', 'roles' => ['gudang', 'ub_jastasma', 'operasi', 'pengadaan', 'admin']],
        // Selaras dengan middleware role: GET /mo & /mo/{mo}.
        '/mo' => ['label' => 'Daftar MO', 'roles' => ['operasi', 'pengadaan', 'admin']],
        // Endpoint: GET/POST /api/operasi/jaminan-makloon, GET /api/jaminan-saya (JaminanMakloonController).
        '/operasi/jaminan-makloon' => ['label' => 'Jaminan Makloon', 'roles' => ['operasi']],
    ];

    /**
     * Halaman yang boleh dibuka tapi tidak ditaruh di navbar. Admin bisa membuka form buat
     * transaksi lewat URL, tapi pembuat transaksi adalah role lapangan. Pengadaan & Keuangan
     * dikerjakan dari dasbor/detail transaksi, bukan dari navbar.
     */
    private const WEB_TANPA_MENU = [
        'admin' => ['/transaksi/baru', '/transaksi/baru-mpp'],
        '*' => ['/pengadaan', '/keuangan'],
    ];

    /** Menu mobile. Fitur back-office (Kelola User, Audit Log) tetap di web. */
    private const MOBILE = [
        '/transaksi' => [
            'label' => 'Antrean Transaksi',
            'keterangan' => 'Transaksi yang menunggu tindakan Anda',
            // Antrean admin selalu kosong -- tidak ada tahap yang aktornya admin.
            'roles' => ['jemput_pangan', 'makloon', 'ub_jastasma', 'pengadaan', 'keuangan'],
        ],
        '/foto' => [
            'label' => 'Foto & Antrean Unggah',
            'keterangan' => 'Potret dokumen, unggah otomatis saat online',
            'roles' => ['jemput_pangan', 'makloon', 'ub_jastasma', 'admin'],
        ],
        '/pengolahan-gabah' => [
            'label' => 'Pengolahan Gabah',
            'keterangan' => 'Validasi alur Gudang dan UB Jastasma',
            // Selaras dengan middleware role: GET /pengolahan-gabah di routes/api.php.
            'roles' => ['gudang', 'ub_jastasma', 'operasi', 'pengadaan', 'admin'],
        ],
        // Dua rekap baca-saja, perannya sama persis dengan menu web.
        '/rekap' => [
            'label' => 'Rekap Sergab',
            'keterangan' => 'Rekap transaksi Serap Gabah yang sudah terkunci',
            'roles' => ['jemput_pangan', 'makloon', 'ub_jastasma', 'pengadaan', 'keuangan', 'admin'],
        ],
        '/jaminan-makloon' => [
            'label' => 'Jaminan Makloon',
            'keterangan' => 'Jaminan & kapasitas total per makloon (data contoh)',
            'roles' => ['operasi'],
        ],
        '/rekap-pengolahan' => [
            'label' => 'Rekap Pengolahan',
            'keterangan' => 'Rekap GDG & UBJ: HGL, LHPK, rendemen, MO/OUT',
            'roles' => ['gudang', 'ub_jastasma', 'operasi', 'pengadaan', 'admin'],
        ],
    ];

    /** Tombol yang tampil/tidaknya bergantung peran, dipakai web & mobile. */
    public const AKSI = [
        // Tombol "Buat Transaksi" di dasbor mobile; skema ditentukan dari role (TJP/MPP).
        'transaksi.buat' => ['jemput_pangan', 'makloon'],
        'transaksi.hapus' => ['admin'],                                       // DELETE /transaksi/{id}
        'foto.unggah' => ['jemput_pangan', 'makloon', 'ub_jastasma', 'admin'], // POST /transaksi/{id}/foto
        'foto.hapus' => ['admin'],                                            // DELETE /transaksi/{id}/foto/{jenis}
        'po.kelola' => ['pengadaan', 'admin'],                                // gabung PO, No. IN, SPP, Sergab
        'po.bayar' => ['keuangan', 'admin'],                                  // review & pembayaran PO
        'pengolahan.buat' => ['gudang', 'ub_jastasma'],                       // POST /pengolahan-gabah
        'pengolahan.koreksi' => ['gudang', 'ub_jastasma'],                    // PATCH /pengolahan-gabah/{id}/koreksi
        'mo.kelola' => ['operasi'],                                           // POST /mo, /mo/{id}/kirim, /mo/{id}/batalkan
        'mo.terima' => ['pengadaan'],                                         // POST /mo/{id}/terima, /mo/{id}/tolak
        'jaminan.kelola' => ['operasi'],                                      // POST /operasi/jaminan-makloon
        'user.kelola' => ['admin'],                                           // /admin/users
        'gudang.kelola' => ['admin'],                                         // /admin/gudang
    ];

    public static function untuk(?string $role): array
    {
        $boleh = fn (array $item) => in_array($role, $item['roles'], true);
        $tanpaMenu = [...self::WEB_TANPA_MENU['*'], ...(self::WEB_TANPA_MENU[$role] ?? [])];

        $web = array_filter(self::WEB, $boleh);
        $mobile = array_filter(self::MOBILE, $boleh);

        return [
            'web' => [
                'halaman' => array_keys($web),
                'menu' => collect($web)->except($tanpaMenu)
                    ->map(fn ($item, $path) => ['path' => $path, 'label' => $item['label']])->values()->all(),
            ],
            'mobile' => [
                'menu' => collect($mobile)
                    ->map(fn ($item, $path) => ['path' => $path, 'label' => $item['label'], 'keterangan' => $item['keterangan']])
                    ->values()->all(),
            ],
            'aksi' => array_keys(array_filter(self::AKSI, fn ($roles) => in_array($role, $roles, true))),
        ];
    }
}
