// Agregasi data monitoring untuk grafik. Dipisah dari halaman supaya bisa diuji tanpa render.

import type { BarisRekapMakloon } from '../hooks/useRekapMakloon'

export type MakloonRow = {
  id: number
  nama_maklon: string | null
  kecamatan: string | null
  kabupaten: string | null
  is_active: boolean
  transaksi_aktif: { TJP: number; MPP: number }
}
export type MakloonGroup = { wilayah: string; total_makloon: number; makloon: MakloonRow[] }

/** Transaksi aktif per kabupaten, terbanyak dulu; wilayah tanpa transaksi aktif dibuang. */
export function aktifPerWilayah(groups: MakloonGroup[]) {
  return groups
    .map((g) => ({
      wilayah: g.wilayah,
      makloon: g.makloon.length,
      TJP: g.makloon.reduce((a, m) => a + m.transaksi_aktif.TJP, 0),
      MPP: g.makloon.reduce((a, m) => a + m.transaksi_aktif.MPP, 0),
    }))
    .filter((w) => w.TJP + w.MPP > 0)
    .sort((a, b) => b.TJP + b.MPP - (a.TJP + a.MPP))
}

/**
 * Gabah diterima per makloon dipecah jadi tiga bagian yang berjumlah = diterima:
 * sudah diolah, sudah IN tapi belum diolah, dan belum IN. Nilai negatif (data belum sinkron)
 * dipotong ke 0 supaya batang tidak terbalik.
 */
export function komposisiGabah(rows: BarisRekapMakloon[], n = 10) {
  return [...rows]
    .sort((a, b) => b.gabah_diterima - a.gabah_diterima)
    .slice(0, n)
    .map((r) => {
      const diolah = Math.max(0, Math.min(r.olah_selesai, r.gabah_sudah_in))
      return {
        id: r.makloon_user_id,
        nama: r.nama_maklon,
        wilayah: r.kabupaten,
        nilai: [diolah, Math.max(0, r.gabah_sudah_in - diolah), Math.max(0, r.gabah_diterima - r.gabah_sudah_in)],
      }
    })
}
