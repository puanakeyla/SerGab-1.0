import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { apiErrorMessage, pesanGalat } from './apiError.ts'

const http = (status: number, data: object = {}) => ({ isAxiosError: true, response: { status, data } })

test('pesan galat mengikuti status, validasi, dan pesan backend', () => {
  assert.equal(pesanGalat(http(422, { message: 'x', errors: { no_lhpk: ['Nomor LHPK sudah digunakan.'] } })), 'Nomor LHPK sudah digunakan.')
  assert.equal(pesanGalat(http(422, { message: 'Admin sudah punya akses penuh.' })), 'Admin sudah punya akses penuh.')
  assert.match(pesanGalat(http(403, { message: 'This action is unauthorized.' })), /tidak punya akses/)
  assert.equal(pesanGalat(http(403, { message: 'Hanya Operasi yang boleh.' })), 'Hanya Operasi yang boleh.')
  assert.match(pesanGalat(http(404, { message: 'No query results for model [App\\Models\\User].' })), /tidak ditemukan/)
  assert.match(pesanGalat(http(419)), /kedaluwarsa/)
  assert.match(pesanGalat(http(500, { message: 'Server Error' })), /Server sedang bermasalah/)
  assert.match(pesanGalat({ isAxiosError: true, code: 'ERR_NETWORK' }), /terhubung ke server/)
  assert.equal(pesanGalat(new Error('Pilih file dulu.')), 'Pilih file dulu.')
  assert.equal(apiErrorMessage(null, 'Gagal menyimpan.'), 'Gagal menyimpan.')
  assert.equal(apiErrorMessage(http(400), 'Gagal menyimpan.'), 'Gagal menyimpan.')
})
