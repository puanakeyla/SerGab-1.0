import { useQuery } from '@tanstack/react-query'
import api from '../lib/api'

export type FotoPengolahan = { jenis: string; url: string; thumb_url: string }
export type Hgl = {
  no_nota_timbang: string
  tanggal_terima: string
  hgl_kg: string
  jumlah_karung: number | null
  keterangan: string | null
  foto: FotoPengolahan[]
}
export type Lhpk = {
  no_lhpk: string
  tanggal_lhpk: string
  kuantum_olah_kg: string
  ka1: string | null
  ka2: string | null
  ka3: string | null
  broken_kg: string | null
  menir_kg: string | null
  katul_kg: string | null
  foto: FotoPengolahan[]
}
export type PengolahanGabah = {
  id: number
  no_pengolahan: string
  alur: 'GDG' | 'UBJ'
  current_stage: string
  status: string
  makloon: { id: number; nama_maklon: string } | null
  gudang: { id: number; kode_gudang: string; nama_gudang: string } | null
  rendemen: number | null
  hgl: Hgl | null
  lhpk: Lhpk | null
  penolakan_terakhir: { tahap: string; catatan: string; ditolak_oleh: { username: string }; ditolak_pada: string } | null
  aksi_tersedia: string[]
}

export function usePengolahanGabah() {
  return useQuery({
    queryKey: ['pengolahan-gabah'],
    queryFn: async () => {
      const { data } = await api.get<{ data: PengolahanGabah[]; meta: { total: number } }>('/api/pengolahan-gabah', {
        params: { per_page: 100 },
      })
      return data
    },
  })
}
