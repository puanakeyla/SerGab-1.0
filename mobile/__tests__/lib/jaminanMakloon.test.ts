import { hitungPantauan } from '@/lib/jaminanMakloon';

// Rumus sama dengan web (frontend/src/lib/jaminanMakloonDummy.test.ts) dan Konekto Bulog.
test('di tangan & sisa dihitung dan ditahan di nol', () => {
  expect(hitungPantauan(8000, 4000, 10000)).toMatchObject({ gabah_ditangan: 4000, sisa_dapat_diinput_kg: 6000, melewati_batas: false });
  expect(hitungPantauan(2000, 2600, 8000)).toMatchObject({ gabah_ditangan: 0, sisa_dapat_diinput_kg: 8000 });
  expect(hitungPantauan(9000, 3500, 5000)).toMatchObject({ sisa_dapat_diinput_kg: 0, melewati_batas: true });
  expect(hitungPantauan(3000, 0, null)).toMatchObject({ sisa_dapat_diinput_kg: 0, melewati_batas: false });
});
