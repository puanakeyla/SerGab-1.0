// Root layout: layar yang boleh dibuka dijaga dari `user.akses` (backend), dan antrean unggah
// otomatis hanya berjalan untuk role yang punya aksi foto.unggah.
import { Text } from 'react-native';
import { renderRouter, screen } from 'expo-router/testing-library';
import { fireEvent, render } from '@testing-library/react-native';
import RootLayout, { ErrorBoundary } from '@/app/_layout';
import { useAuth } from '@/lib/auth';
import { useUnggahOtomatis } from '@/lib/foto';

jest.mock('@/lib/auth', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: jest.fn(),
}));
jest.mock('@/lib/foto', () => ({ useUnggahOtomatis: jest.fn() }));
jest.mock('@/components/LoncengNotifikasi', () => () => null);
jest.mock('expo-network', () => ({ useNetworkState: () => ({ isConnected: true, isInternetReachable: true }) }));

const layar = (nama: string) => () => <Text>Layar {nama}</Text>;
const RUTE = {
  _layout: RootLayout,
  index: layar('dasbor'),
  login: layar('login'),
  detail: layar('detail'),
  transaksi: layar('antrean'),
  foto: layar('foto'),
};

function sebagai(user: object | null) {
  (useAuth as jest.Mock).mockReturnValue({ user, loading: false });
}
const userDengan = (menu: string[], aksi: string[]) => ({
  id: 9,
  role: { nama_role: 'x' },
  akses: { mobile: { menu: menu.map((path) => ({ path, label: path, keterangan: '' })) }, aksi },
});

beforeEach(() => jest.clearAllMocks());

describe('Root layout', () => {
  test('belum login: diarahkan ke layar login', async () => {
    sebagai(null);
    await renderRouter(RUTE, { initialUrl: '/transaksi' });
    expect(screen.getByText('Layar login')).toBeOnTheScreen();
    expect(useUnggahOtomatis).toHaveBeenCalledWith(null);
  });

  test('menu dari backend memuat /transaksi: layar antrean bisa dibuka', async () => {
    sebagai(userDengan(['/transaksi', '/foto'], ['foto.unggah']));
    await renderRouter(RUTE, { initialUrl: '/transaksi' });
    expect(screen.getByText('Layar antrean')).toBeOnTheScreen();
    expect(useUnggahOtomatis).toHaveBeenCalledWith(9);
  });

  test('tanpa /transaksi di menu (mis. admin): layar antrean tertutup', async () => {
    sebagai(userDengan(['/foto'], []));
    await renderRouter(RUTE, { initialUrl: '/transaksi' });
    expect(screen.queryByText('Layar antrean')).toBeNull();
    expect(useUnggahOtomatis).toHaveBeenCalledWith(null);
  });
});

describe('ErrorBoundary global', () => {
  test('menampilkan pesan galat dan tombol Coba lagi memanggil retry', async () => {
    const retry = jest.fn(async () => {});
    const layar = await render(<ErrorBoundary error={new Error('data.map is not a function')} retry={retry} />);
    expect(layar.getByText('Layar ini mengalami gangguan')).toBeOnTheScreen();
    expect(layar.getByText('data.map is not a function')).toBeOnTheScreen();
    fireEvent.press(layar.getByRole('button', { name: 'Coba lagi' }));
    expect(retry).toHaveBeenCalled();
  });
});
