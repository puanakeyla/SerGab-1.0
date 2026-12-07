import { ambilJatah, kirimKoreksi } from '@/lib/koreksi';
import { api } from '@/lib/api';

jest.mock('@/lib/api', () => ({ api: jest.fn() }));
const apiMock = api as jest.Mock;

describe('koreksi', () => {
  test('jatah dibaca dari /me, koreksi dikirim dengan alasan dan mengembalikan sisa', async () => {
    apiMock.mockResolvedValueOnce({ user: { kuota_koreksi: 2 } });
    expect(await ambilJatah()).toBe(2);
    expect(apiMock).toHaveBeenLastCalledWith('/me');

    apiMock.mockResolvedValueOnce({ data: {}, kuota_koreksi: 1 });
    expect(await kirimKoreksi(9, { hgl_kg: 120 }, ' salah ketik ')).toBe(1);
    expect(apiMock).toHaveBeenLastCalledWith('/pengolahan-gabah/9/koreksi', { method: 'PATCH', body: { hgl_kg: 120, alasan: 'salah ketik' } });
  });
});
