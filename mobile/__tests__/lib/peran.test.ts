// Menu & tombol per peran: data datang dari backend (user.akses), klien hanya membacanya.
import { boleh, bolehHalaman, labelRole, type Akses } from '@/lib/peran';

const akses = (menu: string[], aksi: string[]): { akses: Akses } => ({
  akses: { mobile: { menu: menu.map((path) => ({ path, label: path, keterangan: '' })) }, aksi },
});

describe('peran', () => {
  test('bolehHalaman mengikuti menu mobile dari backend', () => {
    const makloon = akses(['/transaksi', '/foto'], []);
    const admin = akses(['/foto'], []);
    expect(bolehHalaman(makloon, '/transaksi')).toBe(true);
    expect(bolehHalaman(admin, '/transaksi')).toBe(false);
    expect(bolehHalaman(admin, '/foto')).toBe(true);
  });

  test('boleh mengikuti daftar aksi dari backend', () => {
    const jp = akses([], ['transaksi.buat', 'foto.unggah']);
    expect(boleh(jp, 'transaksi.buat')).toBe(true);
    expect(boleh(jp, 'foto.hapus')).toBe(false);
  });

  test('tanpa user (belum login) tidak ada yang boleh', () => {
    expect(boleh(null, 'foto.unggah')).toBe(false);
    expect(bolehHalaman(undefined, '/foto')).toBe(false);
  });

  test('labelRole memberi nama ramah, role tak dikenal tetap terbaca', () => {
    expect(labelRole('ub_jastasma')).toBe('UB Jastasma');
    expect(labelRole('role_baru')).toBe('role baru');
  });
});
