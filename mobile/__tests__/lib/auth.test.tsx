// AuthProvider: memulihkan sesi dari SecureStore, login menyimpan token, logout membersihkan.
import * as SecureStore from 'expo-secure-store';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { api, ApiError, setToken } from '@/lib/api';
import { AuthProvider, useAuth } from '@/lib/auth';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));
jest.mock('@/lib/api', () => ({
  ...jest.requireActual('@/lib/api'),
  api: jest.fn(),
  setToken: jest.fn(),
  setOnUnauthorized: jest.fn(),
}));

const apiMock = api as jest.Mock;
const store = SecureStore as jest.Mocked<typeof SecureStore>;
const USER = { id: 1, username: 'jp1', nama_maklon: null, role: { nama_role: 'jemput_pangan' }, akses: { mobile: { menu: [] }, aksi: [] } };
const wrapper = ({ children }: { children: ReactNode }) => <AuthProvider>{children}</AuthProvider>;

beforeEach(() => jest.clearAllMocks());

describe('AuthProvider', () => {
  test('tanpa token tersimpan: selesai memuat dalam keadaan belum login', async () => {
    store.getItemAsync.mockResolvedValue(null);
    const { result } = await renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toBeNull();
    expect(apiMock).not.toHaveBeenCalled();
  });

  test('token tersimpan: sesi dipulihkan lewat /me', async () => {
    store.getItemAsync.mockResolvedValue('token-lama');
    apiMock.mockResolvedValue({ user: USER });
    const { result } = await renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.user).toEqual(USER));
    expect(setToken).toHaveBeenCalledWith('token-lama');
    expect(apiMock).toHaveBeenCalledWith('/me');
  });

  test('token tersimpan tapi /me gagal: tetap di layar login', async () => {
    store.getItemAsync.mockResolvedValue('token-lama');
    apiMock.mockRejectedValue(new ApiError(401, {}));
    const { result } = await renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toBeNull();
    expect(setToken).toHaveBeenLastCalledWith(null);
  });

  test('login mengirim device_name dan menyimpan token di SecureStore', async () => {
    store.getItemAsync.mockResolvedValue(null);
    apiMock.mockResolvedValue({ user: USER, token: 'token-baru' });
    const { result } = await renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => result.current.login('jp1', 'rahasia'));

    expect(apiMock).toHaveBeenCalledWith('/login', {
      method: 'POST',
      body: { username: 'jp1', password: 'rahasia', device_name: expect.stringMatching(/^sergab-/) },
    });
    expect(store.setItemAsync).toHaveBeenCalledWith('sergab_token', 'token-baru');
    expect(result.current.user).toEqual(USER);
  });

  test('logout menghapus token walau server tidak terjangkau', async () => {
    store.getItemAsync.mockResolvedValue('token-lama');
    apiMock.mockResolvedValueOnce({ user: USER }).mockRejectedValueOnce(new TypeError('offline'));
    const { result } = await renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.user).not.toBeNull());

    await act(() => result.current.logout());

    expect(store.deleteItemAsync).toHaveBeenCalledWith('sergab_token');
    expect(result.current.user).toBeNull();
  });

  test('useAuth di luar AuthProvider melempar galat yang jelas', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(async () => renderHook(() => useAuth())).rejects.toThrow('useAuth harus dipakai di dalam <AuthProvider>');
  });
});
