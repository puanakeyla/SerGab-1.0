import { keepPreviousData, useQuery } from '@tanstack/react-query'
import api from '../lib/api'
import type { PaginationMeta } from './useTransaksiList'

export type Role = {
  id: number
  nama_role: string
  /** Menu yang didapat role ini (AksesPeran), untuk penjelasan saat menetapkan peran. */
  menu_web?: string[]
  menu_mobile?: string[]
}

export type FilterAkun = { q?: string; role?: string; status?: 'aktif' | 'nonaktif' | 'semua' }
export type HitungAkun = { per_role: Record<string, number>; nonaktif: number }

export type AdminUser = {
  id: number
  username: string
  role_id: number
  role: Role
  nama_maklon: string | null
  kecamatan: string | null
  kabupaten: string | null
  is_active: boolean
  /** Non-null = akses edit rekap sementara sedang terbuka untuk user ini. */
  akses_edit_dibuka_at: string | null
  kuota_koreksi?: number
  created_at: string
  updated_at: string
}

export function useAdminUsers(page = 1, perPage = 20, filter: FilterAkun = {}) {
  const params = Object.fromEntries(Object.entries({ ...filter, page, per_page: perPage }).filter(([, v]) => v !== '' && v !== undefined))
  return useQuery({
    queryKey: ['admin-users', params],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data } = await api.get<{ data: AdminUser[]; meta: PaginationMeta; hitung?: HitungAkun }>('/api/admin/users', { params })
      return { items: data.data, meta: data.meta, hitung: data.hitung }
    },
  })
}

export function useAdminRoles() {
  return useQuery({
    queryKey: ['admin-roles'],
    queryFn: async () => {
      const { data } = await api.get<{ data: Role[] }>('/api/admin/roles')
      return data.data
    },
  })
}
