// Label dari AppNav & lib/kerjaanTransaksi.ts di web. Server tetap penentu akhir (middleware `role:`).

export const ROLE_LABEL: Record<string, string> = {
  admin: 'Administrator',
  jemput_pangan: 'Jemput Pangan',
  makloon: 'Makloon',
  ub_jastasma: 'UB Jastasma',
  pengadaan: 'Pengadaan',
  keuangan: 'Keuangan',
  gudang: 'Gudang',
  operasi: 'Operasi',
};

export const labelRole = (role: string) => ROLE_LABEL[role] ?? role.replace(/_/g, ' ');

export const STAGE_LABEL: Record<string, string> = {
  jemput_pangan: 'Jemput Pangan',
  makloon: 'Makloon',
  makloon_kirim: 'Makloon Kirim',
  makloon_terima: 'Makloon Terima',
  ub_jastasma: 'UB Jastasma',
  pengadaan: 'Pengadaan',
  keuangan: 'Keuangan',
};

export type KerjaanId = 'periksa' | 'isi' | 'draft' | 'ditolak';
export const KERJAAN_URUT: KerjaanId[] = ['periksa', 'isi', 'draft', 'ditolak'];
export const KERJAAN_LABEL: Record<KerjaanId, string> = {
  periksa: 'Perlu dicek',
  isi: 'Perlu diisi',
  draft: 'Draft belum dikirim',
  ditolak: 'Perlu diperbaiki',
};

/** Menu & tombol per role datang dari backend (user.akses, App\Support\AksesPeran). */
export type Akses = {
  mobile: { menu: { path: string; label: string; keterangan: string }[] };
  aksi: string[];
};

type DenganAkses = { akses: Akses } | null | undefined;

export const bolehHalaman = (user: DenganAkses, path: '/transaksi' | '/foto' | '/pengolahan-gabah' | '/rekap' | '/rekap-pengolahan' | '/jaminan-makloon') =>
  !!user?.akses.mobile.menu.some((m) => m.path === path);

/** Tombol berperan, mis. boleh(user, 'transaksi.buat'). Kuncinya: AksesPeran::AKSI di backend. */
export const boleh = (user: DenganAkses, aksi: string) => !!user?.akses.aksi.includes(aksi);
