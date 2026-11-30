// Hook useApi: status memuat, data, pesan galat, dan muat ulang.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { api, ApiError } from '@/lib/api';
import { useApi } from '@/lib/useApi';

jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: jest.fn() }));
const apiMock = api as jest.Mock;

beforeEach(() => apiMock.mockReset());

describe('useApi', () => {
  test('memuat data dari path', async () => {
    apiMock.mockResolvedValue({ data: [1, 2] });
    const { result } = await renderHook(() => useApi('/transaksi'));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toEqual({ data: [1, 2] });
    expect(result.current.error).toBeNull();
    expect(apiMock).toHaveBeenCalledWith('/transaksi');
  });

  test('galat diubah jadi pesan untuk pengguna', async () => {
    apiMock.mockRejectedValue(new ApiError(500, {}));
    const { result } = await renderHook(() => useApi('/x'));

    await waitFor(() => expect(result.current.error).toBe('Server sedang bermasalah. Coba lagi beberapa saat lagi.'));
    expect(result.current.loading).toBe(false);
  });

  test('path null tidak memanggil API', async () => {
    const { result } = await renderHook(() => useApi(null));
    expect(result.current.loading).toBe(false);
    expect(apiMock).not.toHaveBeenCalled();
  });

  test('muatUlang mengambil data terbaru', async () => {
    apiMock.mockResolvedValueOnce({ n: 1 }).mockResolvedValueOnce({ n: 2 });
    const { result } = await renderHook(() => useApi<{ n: number }>('/x'));
    await waitFor(() => expect(result.current.data?.n).toBe(1));

    await act(() => result.current.muatUlang());
    expect(result.current.data?.n).toBe(2);
  });
});
