import { useSyncExternalStore } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import AppNav from './AppNav'
import ErrorBoundary from './ErrorBoundary'

const pantauJaringan = (ubah: () => void) => {
  window.addEventListener('online', ubah)
  window.addEventListener('offline', ubah)
  return () => {
    window.removeEventListener('online', ubah)
    window.removeEventListener('offline', ubah)
  }
}

// Kerangka halaman terproteksi: nav global ber-logo + isi halaman (Outlet).
export default function AppLayout() {
  const { pathname } = useLocation()
  const online = useSyncExternalStore(pantauJaringan, () => navigator.onLine)

  return (
    <>
      <AppNav />
      {!online && (
        <div role="status" className="sticky top-[57px] z-20 bg-warning px-6 py-2 text-center text-sm font-semibold text-white">
          Anda sedang offline. Data tidak bisa dimuat atau disimpan sampai koneksi kembali.
        </div>
      )}
      {/* key = rute: galat di satu halaman hilang begitu pengguna pindah halaman. */}
      <ErrorBoundary key={pathname} dalamHalaman>
        <Outlet />
      </ErrorBoundary>
    </>
  )
}
