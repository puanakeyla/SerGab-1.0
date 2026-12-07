import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { aktifPerWilayah, komposisiGabah, type MakloonGroup } from './monitoring.ts'
import type { BarisRekapMakloon } from '../hooks/useRekapMakloon.ts'

const m = (TJP: number, MPP: number) => ({ id: 1, nama_maklon: 'x', kecamatan: null, kabupaten: null, is_active: true, transaksi_aktif: { TJP, MPP } })

test('aktifPerWilayah menjumlah, membuang wilayah kosong, dan mengurutkan', () => {
  const groups: MakloonGroup[] = [
    { wilayah: 'A', total_makloon: 2, makloon: [m(1, 0), m(0, 1)] },
    { wilayah: 'B', total_makloon: 1, makloon: [m(0, 0)] },
    { wilayah: 'C', total_makloon: 1, makloon: [m(3, 2)] },
  ]
  assert.deepEqual(aktifPerWilayah(groups).map((w) => [w.wilayah, w.TJP, w.MPP]), [['C', 3, 2], ['A', 1, 1]])
})

test('komposisiGabah: tiga bagian berjumlah = diterima, tanpa nilai negatif', () => {
  const r = (id: number, diterima: number, sudah_in: number, olah_selesai: number) =>
    ({ makloon_user_id: id, nama_maklon: `M${id}`, kabupaten: null, gabah_diterima: diterima, gabah_sudah_in: sudah_in, olah_selesai }) as BarisRekapMakloon
  const hasil = komposisiGabah([r(1, 100, 80, 50), r(2, 500, 500, 600), r(3, 10, 0, 0)], 2)
  assert.deepEqual(hasil.map((h) => h.id), [2, 1])
  assert.deepEqual(hasil[0].nilai, [500, 0, 0])
  assert.deepEqual(hasil[1].nilai, [50, 30, 20])
})
