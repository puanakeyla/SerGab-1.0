import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ambilJaminanDummy, jaminanSayaDummy, simpanJaminanDummy } from '../lib/jaminanMakloonDummy'

// Kontrak data sama dengan API Konekto Bulog (JaminanMakloonController), supaya menyambungkan
// ke backend nanti cukup mengganti isi queryFn/mutationFn di bawah.

export type JaminanMakloonItem = {
  makloon_user_id: number
  nama_maklon: string
  username: string
  kecamatan: string | null
  kabupaten: string | null
  jaminan: null | {
    id: number
    bentuk_jaminan: string | null
    jaminan_rp: number
    kapasitas_total_kg: number
  }
  pantauan: {
    gabah_masuk: number
    gabah_kembali: number
    gabah_ditangan: number
    sisa_dapat_diinput_kg: number
    melewati_batas: boolean
  }
}

export type SimpanJaminanMakloonPayload = {
  makloon_user_id: number
  bentuk_jaminan: string | null
  jaminan_rp: number
  kapasitas_total_kg: number
}

/** Aturan jaminan milik makloon yang sedang login: panel baca-saja di form tahap Makloon. */
export type JaminanSaya = {
  bentuk_jaminan: string | null
  jaminan_rp: number
  kapasitas_total_kg: number
  gabah_masuk_kg: number
  gabah_kembali_kg: number
  gabah_ditangan_kg: number
  sisa_dapat_diinput_kg: number
}

/** true selama halaman masih memakai data contoh; dipakai untuk memasang pita peringatan. */
export const JAMINAN_DATA_CONTOH = true

export function useJaminanSaya() {
  return useQuery({ queryKey: ['jaminan-saya'], queryFn: jaminanSayaDummy })
}

export function useJaminanMakloon(q = '') {
  return useQuery({ queryKey: ['jaminan-makloon', q], queryFn: () => ambilJaminanDummy(q) })
}

export function useSimpanJaminanMakloon() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: simpanJaminanDummy,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['jaminan-makloon'] })
      void queryClient.invalidateQueries({ queryKey: ['jaminan-saya'] })
    },
  })
}
