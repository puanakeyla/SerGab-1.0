import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { ambilJatah, aturJatah, jatahValid, kirimKoreksi } from './koreksi.ts'

test('jatahValid hanya menerima 0-99', () => {
  assert.equal(jatahValid('0'), 0)
  assert.equal(jatahValid(' 99 '), 99)
  for (const salah of ['', '100', '-1', '2.5', 'a']) assert.equal(jatahValid(salah), null)
})

test('koreksi mengurangi jatah satu per satu sampai habis', async () => {
  await aturJatah(7, 2)
  assert.equal(await kirimKoreksi(7, 'salah ketik kg'), 1)
  assert.equal(await kirimKoreksi(7, 'salah ketik kg'), 0)
  await assert.rejects(kirimKoreksi(7, 'salah ketik kg'), /habis/)
  assert.equal(await ambilJatah(7), 0)
  await assert.rejects(kirimKoreksi(8, 'abc'), /minimal 5/)
  await assert.rejects(aturJatah(7, 100), /0-99/)
})
