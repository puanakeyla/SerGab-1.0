import { createContext, useContext, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'

type Role = { id: number; nama_role: string }
/**
 * Menu & tombol sesuai peran, dihitung backend (App\Support\AksesPeran) dan ikut di /api/me.
 * Hanya penentu tampilan -- server tetap menolak aksi yang tidak berhak.
 */
export type Akses = {
  web: { halaman: string[]; menu: { path: string; label: string }[] }
  aksi: string[]
}
type User = {
  id: number
  username: string
  role_id: number
  nama_maklon: string | null
  kecamatan: string | null
  kabupaten: string | null
  /** Diisi admin lewat Kelola User saat user perlu memperbaiki datanya yang sudah terkunci. */
  akses_edit_dibuka_at: string | null
  /** Sisa jatah koreksi data terkunci (Gudang/UB Jastasma), diatur Admin. */
  kuota_koreksi?: number
  role: Role
  akses: Akses
}

type AuthContextValue = {
  user: User | undefined
  isLoading: boolean
  login: (username: string, password: string) => Promise<void>
  logout: () => Promise<void>
  /** Tombol berperan, mis. boleh('foto.hapus'). Kuncinya: AksesPeran::AKSI di backend. */
  boleh: (aksi: string) => boolean
  bolehHalaman: (path: string) => boolean
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()

  const { data, isLoading } = useQuery<User | null>({
    queryKey: ['me'],
    queryFn: async () => {
      const { data } = await api.get<{ user: User }>('/api/me')
      return data.user
    },
    retry: false,
  })
  const user = data ?? undefined

  const login = async (username: string, password: string) => {
    await api.get('/sanctum/csrf-cookie')
    await api.post('/api/login', { username, password })
    await queryClient.invalidateQueries({ queryKey: ['me'] })
  }

  const logout = async () => {
    await api.post('/api/logout')
    // null, bukan undefined: React Query v5 mengabaikan setQueryData(..., undefined), sehingga
    // dulu user tetap tampil login di dasbor sesudah menekan Keluar.
    queryClient.setQueryData(['me'], null)
  }

  const boleh = (aksi: string) => !!user?.akses.aksi.includes(aksi)
  const bolehHalaman = (path: string) => !!user?.akses.web.halaman.includes(path)

  return (
    <AuthContext.Provider value={{ user, isLoading, login, logout, boleh, bolehHalaman }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
