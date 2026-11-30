// Layar Antrean Transaksi: menampilkan apa yang disaring server, filter kerjaan, dan buka detail.
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Antrean from '@/app/transaksi';
import { api, ApiError } from '@/lib/api';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), setParams: jest.fn() },
  useLocalSearchParams: jest.fn(),
}));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: jest.fn() }));

const apiMock = api as jest.Mock;
const halaman = (data: object[]) => ({ data, meta: { current_page: 1, last_page: 1, total: data.length } });

beforeEach(() => {
  jest.clearAllMocks();
  (useLocalSearchParams as jest.Mock).mockReturnValue({});
});

describe('Antrean Transaksi', () => {
  test('menampilkan transaksi beserta tahap dan badge kerjaannya', async () => {
    apiMock.mockResolvedValue(halaman([{ id_transaksi: '00001/11/2026/TJP', skema: 'TJP', current_stage: 'makloon', kerjaan: 'periksa' }]));
    await render(<Antrean />);

    expect(await screen.findByText('00001/11/2026/TJP')).toBeOnTheScreen();
    expect(screen.getByText('Skema TJP · Makloon')).toBeOnTheScreen();
    expect(screen.getAllByText('Perlu dicek').length).toBe(2); // chip filter + badge baris
    expect(screen.getByText('1 transaksi')).toBeOnTheScreen();
  });

  test('filter kerjaan dari URL ikut dikirim ke server', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ kerjaan: 'ditolak' });
    apiMock.mockResolvedValue(halaman([]));
    await render(<Antrean />);

    await screen.findByText('Tidak ada transaksi yang menunggu tindakan Anda.');
    expect(apiMock).toHaveBeenCalledWith('/transaksi?page=1&per_page=20&kerjaan=ditolak');
  });

  test('chip filter mengganti parameter kerjaan', async () => {
    apiMock.mockResolvedValue(halaman([]));
    await render(<Antrean />);
    await fireEvent.press(await screen.findByText('Draft belum dikirim'));
    expect(router.setParams).toHaveBeenCalledWith({ kerjaan: 'draft' });
  });

  test('menekan baris membuka detail transaksi', async () => {
    apiMock.mockResolvedValue(halaman([{ id_transaksi: '00002/11/2026/MPP', skema: 'MPP', current_stage: 'ub_jastasma' }]));
    await render(<Antrean />);
    await fireEvent.press(await screen.findByText('00002/11/2026/MPP'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/detail', params: { id: '00002/11/2026/MPP' } });
  });

  test('galat server ditampilkan sebagai pesan', async () => {
    apiMock.mockRejectedValue(new ApiError(403, {}));
    await render(<Antrean />);
    expect(await screen.findByText('Akun Anda tidak punya akses ke data ini. Hubungi admin bila seharusnya punya.')).toBeOnTheScreen();
  });
});
