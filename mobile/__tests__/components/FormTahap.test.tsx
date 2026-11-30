// FormTahap: simpan draft, syarat Kirim (semua field + foto), dan status foto per jenis.
import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import FormTahap from '@/components/FormTahap';
import { api } from '@/lib/api';
import { daftarAntrean } from '@/lib/foto';
import { URUTAN, type Transaksi } from '@/lib/tahap';

jest.mock('expo-crypto', () => ({ randomUUID: () => 'kunci-kirim' }));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: jest.fn() }));
jest.mock('@/lib/foto', () => ({
  ambilFoto: jest.fn(),
  simpanLokal: jest.fn(),
  unggahSemua: jest.fn(),
  daftarAntrean: jest.fn(),
  pantauAntrean: () => () => {},
  IzinDitolak: class extends Error {},
}));

const apiMock = api as jest.Mock;
const UB = URUTAN.TJP[2]; // 5 field desimal + 1 foto, cukup kecil untuk diuji
const transaksi = (blok?: object): Transaksi => ({
  id_transaksi: '00001/11/2026/TJP',
  skema: 'TJP',
  current_stage: 'ub_jastasma',
  status_keseluruhan: 'berjalan',
  ...(blok ? { data_ub_jastasma: { status: 'draft', ...blok } } : {}),
});

const render_ = (t: Transaksi, onBerubah = jest.fn()) => render(<FormTahap transaksi={t} tahap={UB} userId={1} onBerubah={onBerubah} />);

beforeEach(() => {
  jest.clearAllMocks();
  (daftarAntrean as jest.Mock).mockResolvedValue([]);
  apiMock.mockResolvedValue({ data: [] });
});

describe('FormTahap', () => {
  test('sebelum draft ada: Kirim & tombol foto nonaktif, ada petunjuk simpan draft', async () => {
    await render_(transaksi());
    expect(screen.getByText('Simpan draft dulu, setelah itu foto bisa ditambahkan.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Kirim' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Kamera' })).toBeDisabled();
  });

  test('Simpan draft mengirim PATCH dengan isian yang sudah dikonversi', async () => {
    const onBerubah = jest.fn();
    await render_(transaksi(), onBerubah);
    await fireEvent.changeText(screen.getByLabelText('KA1 (%)'), '14,5');

    await fireEvent.press(screen.getByRole('button', { name: 'Simpan draft' }));

    expect(apiMock).toHaveBeenCalledWith('/transaksi/00001%2F11%2F2026%2FTJP/ub-jastasma', {
      method: 'PATCH',
      body: { aksi: 'draft', ka1: 14.5 },
      idempotencyKey: undefined,
    });
    await waitFor(() => expect(onBerubah).toHaveBeenCalled());
  });

  test('Kirim saat belum lengkap: tampil daftar field & foto yang kurang, tanpa memanggil server', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    await render_(transaksi({ ka1: 14 }));
    apiMock.mockClear();

    await fireEvent.press(screen.getByRole('button', { name: 'Kirim' }));

    expect(alert).toHaveBeenCalledWith('Belum lengkap', 'Field: KA2 (%), KA3 (%), Hampa (%), Butir hijau (%)\nFoto: Foto LHPK/HPK');
    expect(apiMock).not.toHaveBeenCalledWith(expect.stringContaining('ub-jastasma'), expect.anything());
  });

  test('Kirim saat lengkap: dikonfirmasi lalu dikirim sebagai submit dengan kunci tetap', async () => {
    apiMock.mockResolvedValue({ data: [{ jenis_foto: 'foto_lhpk_hpk' }] });
    const alert = jest.spyOn(Alert, 'alert');
    await render_(transaksi({ ka1: 1, ka2: 2, ka3: 3, hampa: 4, butir_hijau: 5 }));
    expect(await screen.findByText('Terunggah ✓')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Kirim' }));
    const kirim = (alert.mock.calls.at(-1)![2] as { text: string; onPress?: () => Promise<void> }[]).find((b) => b.text === 'Kirim')!;
    await act(() => kirim.onPress!());

    expect(apiMock).toHaveBeenCalledWith('/transaksi/00001%2F11%2F2026%2FTJP/ub-jastasma', {
      method: 'PATCH',
      body: { aksi: 'submit', ka1: 1, ka2: 2, ka3: 3, hampa: 4, butir_hijau: 5 },
      idempotencyKey: 'kunci-kirim',
    });
  });

  test('foto yang masih di antrean HP tampil "Menunggu diunggah"', async () => {
    (daftarAntrean as jest.Mock).mockResolvedValue([{ id: 'f', transaksiId: '00001/11/2026/TJP', jenisFoto: 'foto_lhpk_hpk' }]);
    await render_(transaksi({ ka1: 1 }));
    expect(await screen.findByText('Menunggu diunggah')).toBeOnTheScreen();
  });

  test('data yang ditolak menampilkan catatan penolakan', async () => {
    await render_(transaksi({ status: 'ditolak', catatan_penolakan: 'KA1 tidak wajar' }));
    expect(screen.getByText('Ditolak: KA1 tidak wajar. Perbaiki lalu kirim ulang.')).toBeOnTheScreen();
  });
});
