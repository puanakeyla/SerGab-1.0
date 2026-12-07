import { tujuanNotifikasi, waktuNotifikasi, type Notifikasi } from '@/lib/notifikasi';

const n = (x: Partial<Notifikasi>): Notifikasi => ({ id: 1, tipe: 'dikirim', judul: '', pesan: '', transaksi_id: null, data: null, read_at: null, created_at: '', actor: null, ...x });

describe('notifikasi', () => {
  test('tujuan mengikuti jenis notifikasi', () => {
    expect(tujuanNotifikasi(n({ transaksi_id: '00001/12/2026/TJP' }))).toMatchObject({ pathname: '/detail', params: { id: '00001/12/2026/TJP' }, halaman: null });
    expect(tujuanNotifikasi(n({ data: { pengolahan_gabah_id: 7 } }))).toMatchObject({ pathname: '/pengolahan-detail', params: { id: '7' }, halaman: '/pengolahan-gabah' });
    expect(tujuanNotifikasi(n({ data: { mo_id: 3 } }))).toMatchObject({ pathname: '/mo-detail', params: { id: '3' } });
    expect(tujuanNotifikasi(n({}))).toBeNull();
  });

  test('waktu relatif', () => {
    const t = Date.parse('2026-12-07T10:00:00Z');
    expect(waktuNotifikasi('2026-12-07T09:59:40Z', t)).toBe('Baru saja');
    expect(waktuNotifikasi('2026-12-07T09:55:00Z', t)).toBe('5 mnt lalu');
    expect(waktuNotifikasi('2026-12-07T07:00:00Z', t)).toBe('3 jam lalu');
    expect(waktuNotifikasi('2026-12-05T10:00:00Z', t)).toBe('2 hari lalu');
  });
});
