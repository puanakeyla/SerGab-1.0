// Dasbor: menu & tombol tampil sesuai `user.akses` dari backend, bukan dari tabel role di HP.
import { Alert } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import Dasbor from '@/app/index';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  Link: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@/lib/auth', () => ({ useAuth: jest.fn() }));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: jest.fn() }));

const apiMock = api as jest.Mock;
const MENU_LAPANGAN = [
  { path: '/transaksi', label: 'Antrean Transaksi', keterangan: 'Transaksi yang menunggu tindakan Anda' },
  { path: '/foto', label: 'Foto & Antrean Unggah', keterangan: 'Potret dokumen' },
];

function sebagai(role: string, menu: typeof MENU_LAPANGAN, aksi: string[]) {
  (useAuth as jest.Mock).mockReturnValue({
    user: { id: 1, username: `${role}1`, nama_maklon: null, role: { nama_role: role }, akses: { mobile: { menu }, aksi } },
    logout: jest.fn(),
  });
}

const RINGKASAN = { data: { antrean: { periksa: 2, isi: 1, draft: 0, ditolak: 3 } } };

beforeEach(() => {
  jest.clearAllMocks();
  apiMock.mockResolvedValue(RINGKASAN);
});

describe('Dasbor', () => {
  test('Jemput Pangan: menu lapangan, angka antrean, dan tombol Buat Transaksi TJP', async () => {
    sebagai('jemput_pangan', MENU_LAPANGAN, ['transaksi.buat', 'foto.unggah']);
    await render(<Dasbor />);

    expect(await screen.findByText('3')).toBeOnTheScreen();
    expect(screen.getByText('Antrean Transaksi')).toBeOnTheScreen();
    expect(screen.getByText('Foto & Antrean Unggah')).toBeOnTheScreen();
    expect(screen.getByText('+ Buat Transaksi TJP')).toBeOnTheScreen();
    expect(screen.getByText('Menunggu tindakan Anda')).toBeOnTheScreen();
  });

  test('Admin: hanya menu yang dikirim backend, tanpa antrean dan tanpa tombol buat', async () => {
    sebagai('admin', [MENU_LAPANGAN[1]], ['foto.unggah', 'foto.hapus']);
    apiMock.mockResolvedValue({ data: { antrean: {}, rekap: { total: 10, selesai: 4, perlu_diproses: 5, ditolak: 1 } } });
    await render(<Dasbor />);

    expect(await screen.findByText('Rekap transaksi')).toBeOnTheScreen();
    expect(screen.queryByText('Antrean Transaksi')).toBeNull();
    expect(screen.queryByText('Menunggu tindakan Anda')).toBeNull();
    expect(screen.queryByText(/Buat Transaksi/)).toBeNull();
  });

  test('tombol Buat tidak tampil bila backend tidak memberi aksi transaksi.buat', async () => {
    sebagai('makloon', MENU_LAPANGAN, []);
    await render(<Dasbor />);
    await screen.findByText('3');
    expect(screen.queryByText(/Buat Transaksi/)).toBeNull();
  });

  test('kartu antrean membuka daftar transaksi dengan filter kerjaan', async () => {
    sebagai('makloon', MENU_LAPANGAN, ['transaksi.buat']);
    await render(<Dasbor />);
    await fireEvent.press(await screen.findByText('Perlu diperbaiki'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/transaksi', params: { kerjaan: 'ditolak' } });
  });

  test('Buat Transaksi meminta konfirmasi, lalu membuka detail transaksi baru', async () => {
    sebagai('makloon', MENU_LAPANGAN, ['transaksi.buat']);
    const alert = jest.spyOn(Alert, 'alert');
    await render(<Dasbor />);
    await fireEvent.press(await screen.findByText('+ Buat Transaksi MPP'));

    expect(alert).toHaveBeenCalledWith('Buat transaksi MPP baru?', expect.any(String), expect.any(Array));
    apiMock.mockResolvedValueOnce({ data: { id_transaksi: '00001/11/2026/MPP' } });
    const tombolBuat = (alert.mock.calls[0][2] as { text: string; onPress?: () => Promise<void> }[]).find((b) => b.text === 'Buat')!;
    await act(() => tombolBuat.onPress!());

    expect(apiMock).toHaveBeenCalledWith('/transaksi', { method: 'POST' });
    expect(router.push).toHaveBeenCalledWith({ pathname: '/detail', params: { id: '00001/11/2026/MPP' } });
  });
});
