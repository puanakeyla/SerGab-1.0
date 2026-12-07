import { ambilJatah, kirimKoreksi } from '@/lib/koreksi';

describe('koreksi', () => {
  test('jatah berkurang satu per koreksi sampai habis', async () => {
    expect(await ambilJatah(1)).toBe(3);
    expect(await kirimKoreksi(1, 'salah ketik kg')).toBe(2);
    expect(await kirimKoreksi(1, 'salah ketik kg')).toBe(1);
    expect(await kirimKoreksi(1, 'salah ketik kg')).toBe(0);
    await expect(kirimKoreksi(1, 'salah ketik kg')).rejects.toThrow(/habis/);
    await expect(kirimKoreksi(2, 'abc')).rejects.toThrow(/minimal 5/);
  });
});
