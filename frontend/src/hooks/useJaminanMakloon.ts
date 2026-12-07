import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'

// Kontrak: App\Http\Controllers\Api\JaminanMakloonController. Pantauan plafon dihitung server.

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

export function useJaminanSaya() {
  return useQuery({
    queryKey: ['jaminan-saya'],
    queryFn: async () => (await api.get<{ data: JaminanSaya | null }>('/api/jaminan-saya')).data.data,
  })
}

export function useJaminanMakloon(q = '') {
  return useQuery({
    queryKey: ['jaminan-makloon', q],
    queryFn: async () => (await api.get<{ data: JaminanMakloonItem[] }>('/api/operasi/jaminan-makloon', { params: { q: q || undefined } })).data.data,
  })
}

export function useSimpanJaminanMakloon() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (payload: SimpanJaminanMakloonPayload) =>
      (await api.post<{ data: NonNullable<JaminanMakloonItem['jaminan']> }>('/api/operasi/jaminan-makloon', payload)).data.data,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['jaminan-makloon'] })
      void queryClient.invalidateQueries({ queryKey: ['jaminan-saya'] })
    },
  })
}
