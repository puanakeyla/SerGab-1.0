// Layar Login: tombol aktif hanya bila terisi, username di-trim, galat server ditampilkan.
import { fireEvent, render, screen } from '@testing-library/react-native';
import Login from '@/app/login';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';

jest.mock('@/lib/auth', () => ({ useAuth: jest.fn() }));
const login = jest.fn();
(useAuth as jest.Mock).mockReturnValue({ login });

beforeEach(() => login.mockReset());

const isi = async (username: string, password: string) => {
  await fireEvent.changeText(screen.getByLabelText('Username'), username);
  await fireEvent.changeText(screen.getByLabelText('Password'), password);
};

describe('Layar Login', () => {
  test('tombol Masuk nonaktif sampai username dan password diisi', async () => {
    await render(<Login />);
    expect(screen.getByRole('button', { name: 'Masuk' })).toBeDisabled();

    await isi('jp1', 'rahasia');
    expect(screen.getByRole('button', { name: 'Masuk' })).toBeEnabled();
  });

  test('menekan Masuk memanggil login dengan username yang sudah di-trim', async () => {
    login.mockResolvedValue(undefined);
    await render(<Login />);
    await isi('  jp1  ', 'rahasia');

    await fireEvent.press(screen.getByRole('button', { name: 'Masuk' }));

    expect(login).toHaveBeenCalledWith('jp1', 'rahasia');
  });

  test('login gagal menampilkan pesan dari server', async () => {
    login.mockRejectedValue(new ApiError(422, { errors: { username: ['Username atau password salah.'] } }));
    await render(<Login />);
    await isi('jp1', 'salah');

    await fireEvent.press(screen.getByRole('button', { name: 'Masuk' }));

    expect(await screen.findByText('Username atau password salah.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Masuk' })).toBeEnabled();
  });
});
