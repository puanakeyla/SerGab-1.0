import { useQuery } from '@tanstack/react-query'
import api from '../lib/api'

export type FotoPengolahan = { jenis: string; url: string; thumb_url: string }
export type Hgl = {
  tanggal_terima: string
  hgl_kg: string
  estimasi_gabah_kg: string | null
  plat_mobil: string | null
  supir: string | null
  foto: FotoPengolahan[]
  locked_at: string | null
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
  locked_at: string | null
}
export type StatusTahap = 'diterima' | 'menunggu_review' | 'diproses' | 'ditolak' | 'belum'
export type TahapPengolahan = 'gudang' | 'ub_jastasma' | 'operasi' | 'pengadaan'
export type PengolahanGabah = {
  id: number
  no_pengolahan: string
  alur: 'GDG' | 'UBJ'
  current_stage: string
  status: string
  makloon: { id: number; nama_maklon: string } | null
  gudang: { id: number; kode_gudang: string; nama_gudang: string } | null
  terkunci: boolean
  mo_id: number | null
  no_mo: string | null
  no_out: string | null
  tanggal_out: string | null
  /** Dihitung backend (PengolahanStageService::tahapan), urut sesuai alur. */
  tahapan: { tahap: TahapPengolahan; status: StatusTahap; terkunci_pada: string | null }[]
  rendemen: number | null
  hgl: Hgl | null
  lhpk: Lhpk | null
  penolakan_terakhir: { tahap: string; catatan: string; ditolak_oleh: { username: string }; ditolak_pada: string } | null
  riwayat_penolakan: { tahap: string; catatan: string; ditolak_oleh: string | null; ditolak_pada: string }[]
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

export function usePengolahanDetail(id: string | undefined) {
  return useQuery({
    queryKey: ['pengolahan-gabah', id],
    enabled: !!id,
    queryFn: async () => (await api.get<{ data: PengolahanGabah }>(`/api/pengolahan-gabah/${id}`)).data.data,
  })
}
