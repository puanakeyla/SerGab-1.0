// Perakit aplikasi untuk tes: router + React Query + AuthProvider yang sama dengan App.tsx,
// tapi dengan MemoryRouter (URL awal bisa diatur) dan cache React Query baru per tes.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AppRoutes } from '../src/App'
import { AuthProvider } from '../src/hooks/useAuth'
import { galat, jawab, resetServer } from './server'

export function bukaAplikasi(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={[url]}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

/**
 * Isi `akses` sama persis dengan keluaran backend App\Support\AksesPeran::untuk() untuk tiap
 * role -- web tidak menyimpan tabel role sendiri, jadi tes pun memakai bentuk respons /api/me.
 */
const AKSES: Record<string, { halaman: string[]; menu: { path: string; label: string }[]; aksi: string[] }> = {
  admin: {
    halaman: ['/transaksi/baru', '/transaksi/baru-mpp', '/pengadaan', '/keuangan', '/admin/users', '/monitoring', '/rekap', '/admin/audit-logs'],
    menu: [
      { path: '/admin/users', label: 'Kelola User' },
      { path: '/monitoring', label: 'Monitoring' },
      { path: '/rekap', label: 'Rekap Data' },
      { path: '/admin/audit-logs', label: 'Audit Log' },
    ],
    aksi: ['transaksi.hapus', 'foto.unggah', 'foto.hapus', 'po.kelola', 'po.bayar'],
  },
  jemput_pangan: {
    halaman: ['/transaksi/baru', '/rekap'],
    menu: [{ path: '/transaksi/baru', label: 'Buat Transaksi' }, { path: '/rekap', label: 'Rekap Data' }],
    aksi: ['transaksi.buat', 'foto.unggah'],
  },
  makloon: {
    halaman: ['/transaksi/baru-mpp', '/rekap'],
    menu: [{ path: '/transaksi/baru-mpp', label: 'Buat MPP' }, { path: '/rekap', label: 'Rekap Data' }],
    aksi: ['transaksi.buat', 'foto.unggah'],
  },
  ub_jastasma: {
    halaman: ['/rekap'],
    menu: [{ path: '/rekap', label: 'Rekap Data' }],
    aksi: ['foto.unggah'],
  },
  keuangan: {
    halaman: ['/keuangan', '/rekap'],
    menu: [{ path: '/rekap', label: 'Rekap Data' }],
    aksi: ['po.bayar'],
  },
}

export function userDengan(role: keyof typeof AKSES, id = 1) {
  const { aksi, ...web } = AKSES[role]
  return {
    id,
    username: `${role}1`,
    role_id: 1,
    nama_maklon: null,
    kecamatan: null,
    kabupaten: null,
    akses_edit_dibuka_at: null,
    role: { id: 1, nama_role: role },
    akses: { web, aksi },
  }
}

/** Siapkan server tiruan: sudah login sebagai `role`, atau belum login bila null. */
export function loginSebagai(role: keyof typeof AKSES | null) {
  resetServer()
  jawab('GET /api/me', role ? { user: userDengan(role) } : galat(401))
  jawab('GET /api/dashboard/ringkasan', { data: { antrean: { periksa: 0, isi: 0, draft: 0, ditolak: 0, total: 0 } } })
}
