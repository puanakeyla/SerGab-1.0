import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { tautanNotifikasi, useMarkAllNotifikasiRead, useMarkNotifikasiRead, useNotifikasi, type NotifikasiItem } from '../hooks/useNotifikasi'

const LABEL: Record<string, string> = { dikirim: 'Dikirim', diterima: 'Diterima', ditolak: 'Ditolak', pengolahan_gabah: 'Pengolahan', mo: 'MO' }
const TONE: Record<string, string> = { ditolak: 'bg-danger-bg text-danger', diterima: 'bg-success-bg text-success' }

function waktu(value: string) {
  const menit = Math.floor((Date.now() - new Date(value).getTime()) / 60000)
  if (menit < 1) return 'Baru saja'
  if (menit < 60) return `${menit} menit lalu`
  if (menit < 1440) return `${Math.floor(menit / 60)} jam lalu`
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
}

/** Daftar notifikasi lengkap dengan penanda belum dibaca (pola Konekto Bulog). Semua role. */
export default function NotifikasiPage() {
  const navigate = useNavigate()
  const [hanyaBaru, setHanyaBaru] = useState(false)
  const { data, isLoading } = useNotifikasi(true, 50)
  const markRead = useMarkNotifikasiRead()
  const markAllRead = useMarkAllNotifikasiRead()

  const semua = data?.data ?? []
  const unread = data?.unread_count ?? 0
  const items = hanyaBaru ? semua.filter((item) => !item.read_at) : semua

  const buka = (item: NotifikasiItem) => {
    if (!item.read_at) markRead.mutate(item.id)
    const to = tautanNotifikasi(item)
    if (to) navigate(to)
  }

  return (
    <div className="mx-auto max-w-3xl px-6 py-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-primary-dark">Notifikasi</h1>
          <p className="text-sm text-muted">{unread > 0 ? `${unread} notifikasi belum dibaca` : 'Semua notifikasi sudah dibaca'}</p>
        </div>
        <button type="button" onClick={() => markAllRead.mutate()} disabled={unread === 0 || markAllRead.isPending} className="rounded-lg border border-primary px-3 py-1.5 text-xs font-bold text-primary hover:bg-primary hover:text-white disabled:border-border disabled:text-muted disabled:hover:bg-transparent">
          Tandai semua dibaca
        </button>
      </div>

      <div role="tablist" className="mb-3 inline-flex overflow-hidden rounded-lg border border-border bg-white text-sm font-semibold">
        {[false, true].map((baru) => (
          <button key={String(baru)} type="button" role="tab" aria-selected={hanyaBaru === baru} onClick={() => setHanyaBaru(baru)} className={`px-4 py-1.5 ${hanyaBaru === baru ? 'bg-primary text-white' : 'text-slate-600 hover:bg-surface'}`}>
            {baru ? `Belum dibaca (${unread})` : 'Semua'}
          </button>
        ))}
      </div>

      <ul className="overflow-hidden rounded-xl border border-border bg-white">
        {isLoading && <li className="px-5 py-6 text-sm text-muted">Memuat notifikasi...</li>}
        {!isLoading && items.length === 0 && <li className="px-5 py-6 text-sm text-muted">{hanyaBaru ? 'Tidak ada notifikasi yang belum dibaca.' : 'Belum ada notifikasi.'}</li>}
        {items.map((item) => {
          const baru = !item.read_at
          return (
            <li key={item.id} className="border-b border-border last:border-b-0">
              <button type="button" onClick={() => buka(item)} className={`flex w-full gap-3 px-5 py-4 text-left transition-colors hover:bg-surface ${baru ? 'bg-primary-tint/35' : ''}`}>
                <span aria-hidden className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${baru ? 'bg-danger' : 'bg-transparent'}`} />
                <span className="min-w-0 flex-1">
                  <span className="mb-1 flex items-center justify-between gap-2">
                    <span className={`rounded px-2 py-0.5 text-[0.65rem] font-black uppercase ${TONE[item.tipe] ?? 'bg-warning-bg text-warning'}`}>{LABEL[item.tipe] ?? item.tipe.replaceAll('_', ' ')}</span>
                    <span className="shrink-0 text-xs text-muted">{waktu(item.created_at)}</span>
                  </span>
                  <span className={`block text-sm text-primary-dark ${baru ? 'font-bold' : 'font-medium'}`}>
                    {baru && <span className="sr-only">Belum dibaca: </span>}
                    {item.judul}
                  </span>
                  <span className="mt-0.5 block text-xs leading-5 text-slate-500">{item.pesan}</span>
                  {item.actor && <span className="mt-1 block text-[0.7rem] text-muted">oleh {item.actor.nama_maklon ?? item.actor.username}</span>}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {semua.length === 50 && <p className="mt-3 text-center text-xs text-muted">Menampilkan 50 notifikasi terbaru.</p>}
    </div>
  )
}
