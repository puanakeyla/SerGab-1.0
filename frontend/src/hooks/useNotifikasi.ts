import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'

export type NotifikasiItem = {
  id: number
  tipe: 'dikirim' | 'diterima' | 'ditolak' | string
  judul: string
  pesan: string
  transaksi_id: string | null
  data: Record<string, unknown> | null
  read_at: string | null
  created_at: string
  actor: { id: number; username: string; role: string | null; nama_maklon: string | null } | null
}

/** Halaman tujuan notifikasi: transaksi, pengolahan, atau detail MO. */
export function tautanNotifikasi(item: NotifikasiItem) {
  if (item.transaksi_id) return `/transaksi/${encodeURIComponent(item.transaksi_id)}`
  if (item.data?.mo_id) return `/mo/${item.data.mo_id}`
  const id = item.data?.pengolahan_gabah_id
  return id ? `/pengolahan-gabah/${id}` : null
}

/** `belumDibaca` disaring server (`?belum_dibaca=1`), bukan di browser: menyaring di klien hanya
 * melihat `limit` item terbaru, jadi notifikasi belum dibaca yang lebih lama tidak pernah muncul. */
export function useNotifikasi(enabled = true, limit = 15, belumDibaca = false) {
  return useQuery({
    queryKey: ['notifikasi', limit, belumDibaca],
    enabled,
    refetchInterval: 30000,
    queryFn: async () => {
      const { data } = await api.get<{ data: NotifikasiItem[]; unread_count: number }>('/api/notifikasi', { params: { limit, ...(belumDibaca ? { belum_dibaca: 1 } : {}) } })
      return data
    },
  })
}

export function useMarkNotifikasiRead() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api.patch(`/api/notifikasi/${id}/read`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifikasi'] }),
  })
}

export function useMarkAllNotifikasiRead() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api.patch('/api/notifikasi/read-all'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifikasi'] }),
  })
}
