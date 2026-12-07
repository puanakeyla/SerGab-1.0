// Notifikasi (GET /notifikasi): bentuk data & ke layar mana tiap notifikasi membuka.

export type Notifikasi = {
  id: number;
  tipe: string;
  judul: string;
  pesan: string;
  transaksi_id: string | null;
  data: { pengolahan_gabah_id?: number; mo_id?: number } | null;
  read_at: string | null;
  created_at: string;
  actor: { username: string; role: string | null; nama_maklon: string | null } | null;
};

export type DaftarNotifikasi = { data: Notifikasi[]; unread_count: number };

/** Layar tujuan + halaman menu yang harus boleh dibuka role ini (null = terbuka untuk semua). */
export function tujuanNotifikasi(n: Notifikasi) {
  if (n.transaksi_id) return { pathname: '/detail' as const, params: { id: n.transaksi_id }, halaman: null as null | '/pengolahan-gabah' };
  if (n.data?.pengolahan_gabah_id) return { pathname: '/pengolahan-detail' as const, params: { id: String(n.data.pengolahan_gabah_id) }, halaman: '/pengolahan-gabah' as const };
  if (n.data?.mo_id) return { pathname: '/mo-detail' as const, params: { id: String(n.data.mo_id) }, halaman: '/pengolahan-gabah' as const };
  return null;
}

/** "Baru saja", "5 mnt lalu", "3 jam lalu", "2 hari lalu", lalu tanggal. */
export function waktuNotifikasi(iso: string, sekarang = Date.now()) {
  const menit = Math.floor((sekarang - new Date(iso).getTime()) / 60000);
  if (menit < 1) return 'Baru saja';
  if (menit < 60) return `${menit} mnt lalu`;
  if (menit < 60 * 24) return `${Math.floor(menit / 60)} jam lalu`;
  if (menit < 60 * 24 * 7) return `${Math.floor(menit / 1440)} hari lalu`;
  return new Date(iso).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function labelTipe(tipe: string) {
  return ({ dikirim: 'Dikirim', diterima: 'Diterima', ditolak: 'Ditolak', pengolahan_gabah: 'Pengolahan', mo: 'MO' } as Record<string, string>)[tipe] ?? tipe.replaceAll('_', ' ');
}
