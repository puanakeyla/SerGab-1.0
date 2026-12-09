import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom'
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { toast, Toaster } from 'sonner'
import ErrorBoundary from './components/ErrorBoundary'
import { pesanGalat, statusGalat } from './lib/apiError'
import { AuthProvider, useAuth } from './hooks/useAuth'
import LoginPage from './pages/LoginPage'
import LandingPage from './pages/LandingPage'
import AppLayout from './components/AppLayout'
import DashboardPage from './pages/DashboardPage'
import TransaksiJemputPanganPage from './pages/TransaksiJemputPanganPage'
import TransaksiDetailPage from './pages/TransaksiDetailPage'
import TransaksiMakloonBaruPage from './pages/TransaksiMakloonBaruPage'
import PengadaanPage from './pages/PengadaanPage'
import KeuanganPage from './pages/KeuanganPage'
import AdminUsersPage from './pages/AdminUsersPage'
import MonitoringPage from './pages/MonitoringPage'
import RekapPengolahanPage from './pages/RekapPengolahanPage'
import JaminanMakloonPage from './pages/JaminanMakloonPage'
import RekapTransaksiPage from './pages/RekapTransaksiPage'
import AdminAuditLogPage from './pages/AdminAuditLogPage'
import PengolahanGabahPage from './pages/PengolahanGabahPage'
import PengolahanGabahDetailPage from './pages/PengolahanGabahDetailPage'
import AdminGudangPage from './pages/AdminGudangPage'
import NotifikasiPage from './pages/NotifikasiPage'
import MoPage, { MoDetailPage } from './pages/MoPage'

/**
 * Penanganan galat global. Setiap query/mutation yang gagal memunculkan toast berisi pesan yang bisa
 * dibaca, kecuali: 401 (interceptor sudah mengarahkan ke login), sedang offline (ada pita offline),
 * mutation yang punya onError sendiri, atau yang memasang meta { galatSendiri: true } karena sudah
 * menampilkan galatnya di halaman.
 */
function toastGalat(err: unknown) {
  if (statusGalat(err) === 401 || !navigator.onLine) return
  toast.error(pesanGalat(err))
}

const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (err, query) => {
      if (!query.meta?.galatSendiri) toastGalat(err)
    },
  }),
  mutationCache: new MutationCache({
    onError: (err, _vars, _ctx, mutation) => {
      if (!mutation.options.onError && !mutation.meta?.galatSendiri) toastGalat(err)
    },
  }),
  defaultOptions: {
    // Galat 4xx (akses, tidak ditemukan, validasi) tidak akan sembuh dengan mengulang.
    queries: { retry: (gagal, err) => gagal < 2 && !((statusGalat(err) ?? 0) >= 400 && (statusGalat(err) ?? 0) < 500) },
  },
})

// Halaman yang aksesnya dibatasi per role; daftar role-nya dari backend (user.akses.web.halaman).
const HALAMAN_BERPERAN: Record<string, React.ReactNode> = {
  '/transaksi/baru': <TransaksiJemputPanganPage />,
  '/transaksi/baru-mpp': <TransaksiMakloonBaruPage />,
  '/pengadaan': <PengadaanPage />,
  '/keuangan': <KeuanganPage />,
  '/admin/users': <AdminUsersPage />,
  '/admin/audit-logs': <AdminAuditLogPage />,
  '/admin/gudang': <AdminGudangPage />,
  '/pengolahan-gabah': <PengolahanGabahPage />,
  '/mo': <MoPage />,
  '/monitoring': <MonitoringPage />,
  '/rekap': <RekapTransaksiPage />,
  '/rekap-pengolahan': <RekapPengolahanPage />,
  '/operasi/jaminan-makloon': <JaminanMakloonPage />,
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth()

  if (isLoading) return null
  if (!user) return <Navigate to="/login" replace />

  return <>{children}</>
}

/** Role tanpa akses dikembalikan ke dashboard, bukan dibiarkan melihat halaman yang lalu 403. */
function RoleRoute({ path, element }: { path: string; element: React.ReactNode }) {
  const { user, bolehHalaman } = useAuth()
  if (user && !bolehHalaman(path)) return <Navigate to="/dashboard" replace />
  return <>{element}</>
}

function RedirectToTransaksiDetail() {
  const { id } = useParams<{ id: string }>()
  return <Navigate to={`/transaksi/${encodeURIComponent(id ?? '')}`} replace />
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<LandingPage />} />
      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/transaksi/:id" element={<TransaksiDetailPage />} />
        <Route path="/pengolahan-gabah/:id" element={<PengolahanGabahDetailPage />} />
        <Route path="/notifikasi" element={<NotifikasiPage />} />
        <Route path="/mo/:id" element={<RoleRoute path="/mo" element={<MoDetailPage />} />} />
        <Route path="/transaksi/:id/ub-jastasma" element={<RedirectToTransaksiDetail />} />
        <Route path="/transaksi/:id/makloon" element={<RedirectToTransaksiDetail />} />
        {Object.entries(HALAMAN_BERPERAN).map(([path, element]) => (
          <Route key={path} path={path} element={<RoleRoute path={path} element={element} />} />
        ))}
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
        {/* Tema toast disesuaikan token SerGab Lampung (lihat .toast-sergab-* di index.css) */}
        <Toaster
          position="top-right"
          toastOptions={{ classNames: { success: 'toast-sergab-success', error: 'toast-sergab-error' } }}
        />
      </AuthProvider>
    </QueryClientProvider>
    </ErrorBoundary>
  )
}
