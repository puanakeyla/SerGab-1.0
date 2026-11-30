// Layar Detail: panel yang tampil mengikuti giliran (isi / periksa / web / lihat),
// dan Terima/Tolak selalu lewat konfirmasi karena tidak bisa dibatalkan.
import { Alert } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import Detail from '@/app/detail';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Transaksi } from '@/lib/tahap';

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: '00001/11/2026/TJP' }),
  Stack: { Screen: () => null },
}));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'kunci-aksi' }));
jest.mock('@/lib/auth', () => ({ useAuth: jest.fn() }));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: jest.fn() }));
jest.mock('@/lib/foto', () => ({}));
// FormTahap diuji tersendiri; di sini cukup tahu kapan ia dimunculkan.
jest.mock('@/components/FormTahap', () => {
  const { Text } = jest.requireActual('react-native');
  return { __esModule: true, default: ({ tahap }: { tahap: { label: string } }) => <Text>Form {tahap.label}</Text>, Tombol: jest.requireActual('@/components/FormTahap').Tombol };
});

const apiMock = api as jest.Mock;
const sebagai = (role: string) => (useAuth as jest.Mock).mockReturnValue({ user: { id: 1, role: { nama_role: role } } });

function server(t: Partial<Transaksi>) {
  const transaksi = { id_transaksi: '00001/11/2026/TJP', skema: 'TJP', current_stage: 'jemput_pangan', status_keseluruhan: 'berjalan', ...t };
  apiMock.mockImplementation(async (path: string) => (path.endsWith('/foto') ? { data: [{ jenis_foto: 'foto_petani' }] } : { data: transaksi }));
}

const tekanTombolAlert = async (alert: jest.SpyInstance, teks: string) => {
  const tombol = (alert.mock.calls.at(-1)![2] as { text: string; onPress?: () => Promise<void> }[]).find((b) => b.text === teks)!;
  await act(() => tombol.onPress!());
};

beforeEach(() => jest.clearAllMocks());

describe('Detail transaksi', () => {
  test('giliran pengisi: form tahapnya muncul', async () => {
    sebagai('jemput_pangan');
    server({});
    await render(<Detail />);
    expect(await screen.findByText('Form Jemput Pangan')).toBeOnTheScreen();
  });

  test('bukan giliran: hanya informasi, tanpa form maupun tombol Terima', async () => {
    sebagai('ub_jastasma');
    server({});
    await render(<Detail />);
    expect(await screen.findByText('Bukan giliran Anda. Transaksi sedang di tahap Jemput Pangan.')).toBeOnTheScreen();
    expect(screen.queryByText('Terima & kunci')).toBeNull();
  });

  test('tahap level PO diarahkan ke web', async () => {
    sebagai('keuangan');
    server({ current_stage: 'keuangan' });
    await render(<Detail />);
    expect(await screen.findByText(/dilakukan per PO .* di versi web/)).toBeOnTheScreen();
  });

  test('periksa: Terima dikonfirmasi lalu dikirim dengan Idempotency-Key', async () => {
    sebagai('makloon');
    server({ current_stage: 'makloon', data_jemput_pangan: { status: 'menunggu_review', supir: 'Budi' } });
    const alert = jest.spyOn(Alert, 'alert');
    await render(<Detail />);

    expect(await screen.findByText('Periksa data Jemput Pangan')).toBeOnTheScreen();
    expect(await screen.findByText('Dokumen (1/6)')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Terima & kunci'));
    expect(alert).toHaveBeenLastCalledWith('Terima data?', expect.any(String), expect.any(Array));

    await tekanTombolAlert(alert, 'Terima');
    expect(apiMock).toHaveBeenCalledWith('/transaksi/00001%2F11%2F2026%2FTJP/terima', { method: 'POST', body: undefined, idempotencyKey: 'kunci-aksi' });
  });

  test('periksa: Tolak wajib diberi catatan', async () => {
    sebagai('makloon');
    server({ current_stage: 'makloon', data_jemput_pangan: { status: 'menunggu_review' } });
    const alert = jest.spyOn(Alert, 'alert');
    await render(<Detail />);

    const tolak = await screen.findByRole('button', { name: 'Tolak & kembalikan' });
    expect(tolak).toBeDisabled();

    await fireEvent.changeText(screen.getByLabelText('Catatan penolakan'), '  Foto buram  ');
    expect(tolak).toBeEnabled();
    await fireEvent.press(tolak);
    await tekanTombolAlert(alert, 'Tolak');

    expect(apiMock).toHaveBeenCalledWith('/transaksi/00001%2F11%2F2026%2FTJP/tolak', expect.objectContaining({ body: { catatan: 'Foto buram' } }));
  });

  test('alur tahap menampilkan status dan catatan penolakan', async () => {
    sebagai('jemput_pangan');
    server({ data_jemput_pangan: { status: 'ditolak', catatan_penolakan: 'Kuantum salah' } });
    await render(<Detail />);
    expect(await screen.findByText('Catatan: Kuantum salah')).toBeOnTheScreen();
    expect(screen.getByText('Ditolak')).toBeOnTheScreen();
  });
});
