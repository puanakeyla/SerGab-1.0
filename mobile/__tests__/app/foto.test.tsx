// Layar Foto & Antrean Unggah: tombol aktif bila ID transaksi diisi, daftar antrean, status offline.
import { Alert } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useNetworkState } from 'expo-network';
import Foto from '@/app/foto';
import { ApiError } from '@/lib/api';
import { ambilFoto, daftarAntrean, hapusDariAntrean, IzinDitolak, simpanLokal, unggah, unggahSemua } from '@/lib/foto';

jest.mock('expo-network', () => ({ useNetworkState: jest.fn() }));
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 1 } }) }));
jest.mock('@/lib/foto', () => {
  function IzinDitolak(this: { bisaDimintaLagi: boolean }, bisaDimintaLagi: boolean) {
    this.bisaDimintaLagi = bisaDimintaLagi;
  }
  return {
    IzinDitolak,
    ambilFoto: jest.fn(),
    simpanLokal: jest.fn(),
    unggah: jest.fn(),
    unggahSemua: jest.fn(() => Promise.resolve()),
    hapusDariAntrean: jest.fn(),
    daftarAntrean: jest.fn(),
    pantauAntrean: () => () => {},
  };
});

const FOTO = { id: 'f1', uri: 'file:///f1.jpg', transaksiId: '00001/11/2026/TJP', jenisFoto: 'foto_gabah', pemilik: 1 };

beforeEach(() => {
  jest.clearAllMocks();
  (useNetworkState as jest.Mock).mockReturnValue({ isConnected: true, isInternetReachable: true });
  (daftarAntrean as jest.Mock).mockResolvedValue([]);
});

describe('Layar Foto', () => {
  test('antrean kosong dan tombol Kamera nonaktif sebelum ID transaksi diisi', async () => {
    await render(<Foto />);
    expect(await screen.findByText('Belum ada foto yang menunggu diunggah.')).toBeOnTheScreen();
    expect(screen.getByText('Kamera')).toBeDisabled();

    await fireEvent.changeText(screen.getByPlaceholderText(/ID transaksi/), '00001/11/2026/TJP');
    expect(screen.getByText('Kamera')).toBeEnabled();
  });

  test('foto baru disimpan lokal atas nama user lalu langsung dicoba unggah', async () => {
    (ambilFoto as jest.Mock).mockResolvedValue({ uri: 'x', width: 1, height: 1 });
    await render(<Foto />);
    await fireEvent.changeText(screen.getByPlaceholderText(/ID transaksi/), ' 00001/11/2026/TJP ');

    await fireEvent.press(screen.getByText('Galeri'));

    expect(ambilFoto).toHaveBeenCalledWith('galeri');
    expect(simpanLokal).toHaveBeenCalledWith(expect.anything(), '00001/11/2026/TJP', 'foto_gabah', 1);
    expect(unggahSemua).toHaveBeenCalledWith(1);
  });

  test('izin ditolak permanen menawarkan Buka Pengaturan', async () => {
    (ambilFoto as jest.Mock).mockRejectedValue(new (IzinDitolak as unknown as new (b: boolean) => Error)(false));
    const alert = jest.spyOn(Alert, 'alert');
    await render(<Foto />);
    await fireEvent.changeText(screen.getByPlaceholderText(/ID transaksi/), 'T');

    await fireEvent.press(screen.getByText('Kamera'));

    const tombol = (alert.mock.calls.at(-1)![2] as { text: string }[]).map((b) => b.text);
    expect(tombol).toEqual(['Batal', 'Buka Pengaturan']);
  });

  test('antrean menampilkan foto, alasan ditolak server, dan tombol hapus', async () => {
    (daftarAntrean as jest.Mock).mockResolvedValue([{ ...FOTO, gagal: 'Berkas terlalu besar' }]);
    await render(<Foto />);

    expect(await screen.findByText('Antrean unggah (1)')).toBeOnTheScreen();
    expect(screen.getByText('Ditolak server: Berkas terlalu besar')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Hapus foto'));
    expect(hapusDariAntrean).toHaveBeenCalledWith('f1');
  });

  test('unggah manual gagal: diberi tahu bahwa foto tetap tersimpan di HP', async () => {
    (daftarAntrean as jest.Mock).mockResolvedValue([FOTO]);
    (unggah as jest.Mock).mockRejectedValue(new ApiError(500, {}));
    const alert = jest.spyOn(Alert, 'alert');
    await render(<Foto />);

    await act(async () => fireEvent.press(await screen.findByText('Unggah')));

    expect(alert).toHaveBeenCalledWith('Gagal mengunggah', expect.stringContaining('Foto tetap tersimpan di HP.'));
  });

  test('saat offline tampil keterangan unggah otomatis', async () => {
    (useNetworkState as jest.Mock).mockReturnValue({ isConnected: false });
    await render(<Foto />);
    expect(await screen.findByText(/Offline\. Foto tersimpan di HP/)).toBeOnTheScreen();
  });
});
