// Rekap Pengolahan: aturan sama dengan web -- baris masuk setelah tahap pertamanya diterima,
// data tahap yang belum diterima tampil "—".
import { render, screen } from '@testing-library/react-native';
import RekapPengolahan from '@/app/rekap-pengolahan';
import { api } from '@/lib/api';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: jest.fn() }));

const dasar = { makloon: null, gudang: null, rendemen: null, no_mo: null, no_out: null, tanggal_out: null, status: 'diproses', current_stage: 'ub_jastasma' };
const hgl = (locked: boolean) => ({ tanggal_terima: '2026-12-01', hgl_kg: '1000', estimasi_gabah_kg: '1960', plat_mobil: 'BE 1', supir: 'Budi', foto: [], locked_at: locked ? '2026-12-02' : null });

test('hanya baris yang tahap pertamanya diterima yang tampil', async () => {
  (api as jest.Mock).mockResolvedValue({
    data: [
      { ...dasar, id: 1, no_pengolahan: 'GDG-DITERIMA', alur: 'GDG', hgl: hgl(true), lhpk: null },
      { ...dasar, id: 2, no_pengolahan: 'GDG-BELUM', alur: 'GDG', hgl: hgl(false), lhpk: null },
      { ...dasar, id: 3, no_pengolahan: 'UBJ-BELUM', alur: 'UBJ', hgl: null, lhpk: null },
    ],
    meta: { last_page: 1 },
  });
  await render(<RekapPengolahan />);

  expect(await screen.findByText('GDG-DITERIMA')).toBeOnTheScreen();
  expect(screen.queryByText('GDG-BELUM')).toBeNull();
  expect(screen.queryByText('UBJ-BELUM')).toBeNull();
  // Total beras HGL hanya dari baris yang diterima (1.000, bukan 2.000).
  expect(screen.getAllByText('1.000 kg').length).toBeGreaterThan(0);
  expect(screen.queryByText('2.000 kg')).toBeNull();
});
