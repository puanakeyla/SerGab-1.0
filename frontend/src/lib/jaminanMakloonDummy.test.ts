import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { hitungPantauan } from './jaminanMakloonDummy.ts'

test('di tangan = masuk − kembali, sisa = kapasitas − di tangan', () => {
  const p = hitungPantauan(8000, 4000, 10000)
  assert.equal(p.gabah_ditangan, 4000)
  assert.equal(p.sisa_dapat_diinput_kg, 6000)
  assert.equal(p.melewati_batas, false)
})

test('kelebihan setoran ditahan di 0, tidak menambah kapasitas', () => {
  const p = hitungPantauan(2000, 2600, 8000)
  assert.equal(p.gabah_ditangan, 0)
  assert.equal(p.sisa_dapat_diinput_kg, 8000)
})

test('melewati kapasitas: sisa 0 dan ditandai', () => {
  const p = hitungPantauan(9000, 3500, 5000)
  assert.equal(p.sisa_dapat_diinput_kg, 0)
  assert.equal(p.melewati_batas, true)
})

test('jaminan belum diatur: sisa 0, tidak ditandai', () => {
  const p = hitungPantauan(3000, 0, null)
  assert.equal(p.sisa_dapat_diinput_kg, 0)
  assert.equal(p.melewati_batas, false)
})
