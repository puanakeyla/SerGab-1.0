import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import MoPengadaanPanel from '../components/pengolahan/MoPengadaanPanel'
import api from '../lib/api'
import { apiErrorMessage } from '../lib/apiError'
import { kg, labelMo, type Mo } from '../lib/pengolahan'

type Halaman = { data: Mo[]; meta: { current_page: number; last_page: number; total: number; from: number | null; to: number | null } }

const STATUS = [
  ['semua', 'Semua'],
  ['menunggu_review', 'Di Pengadaan'],
  ['ditolak', 'Dikembalikan'],
  ['draft', 'Draft'],
  ['selesai', 'Selesai'],
  ['dibatalkan', 'Dibatalkan'],
] as const

const badgeMo = (status: string) => (status === 'ditolak' ? 'badge-danger' : status === 'selesai' ? 'badge-success' : 'badge')

/** Daftar MO (pola MoPage Konekto): Operasi memantau MO yang dikembalikan, Pengadaan yang menunggu diperiksa. */
export default function MoPage() {
  const [status, setStatus] = useState<(typeof STATUS)[number][0]>('semua')
  const [cariInput, setCariInput] = useState('')
  const [cari, setCari] = useState('')
  const [page, setPage] = useState(1)
  useEffect(() => {
    const t = window.setTimeout(() => { setCari(cariInput.trim()); setPage(1) }, 300)
    return () => window.clearTimeout(t)
  }, [cariInput])

  const daftar = useQuery({
    queryKey: ['mo-daftar', status, cari, page],
    placeholderData: keepPreviousData,
    queryFn: async () => (await api.get<Halaman>('/api/mo', { params: { page, ...(status !== 'semua' ? { status } : {}), ...(cari ? { q: cari } : {}) } })).data,
  })
  const meta = daftar.data?.meta

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
      <header>
        <Link to="/dashboard" className="text-xs font-semibold text-slate-500 hover:text-primary">← Kembali ke dashboard</Link>
        <h1 className="section-title mt-4 text-base">Daftar MO</h1>
        <p className="page-subtitle mt-2">MO gabungan pengolahan per Makloon: dikirim Operasi, diperiksa Pengadaan sampai Nomor OUT terbit.</p>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap rounded-lg bg-primary-tint p-1 text-xs font-semibold text-primary" role="group" aria-label="Status MO">
          {STATUS.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={status === id} onClick={() => { setStatus(id); setPage(1) }} className={'rounded px-4 py-2 ' + (status === id ? 'bg-white shadow-sm' : 'hover:bg-white/60')}>{label}</button>
          ))}
        </div>
        <input className="input w-full bg-white md:w-80" value={cariInput} onChange={(e) => setCariInput(e.target.value)} placeholder="Cari No. MO, No. OUT, makloon" aria-label="Cari MO" />
      </div>

      {daftar.isLoading && <p className="text-sm text-slate-500">Memuat MO...</p>}
      {daftar.error && <p className="alert-danger">{apiErrorMessage(daftar.error, 'Gagal memuat daftar MO.')}</p>}
      {daftar.data?.data.length === 0 && <p className="panel px-4 py-3 text-sm text-slate-500">Tidak ada MO untuk filter ini.</p>}

      {!!daftar.data?.data.length && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead><tr><th>No. MO</th><th>Makloon</th><th>Status</th><th className="text-right">Anggota</th><th className="text-right">Gabah Diolah</th><th className="text-right">Kuantum HGL</th><th>No. OUT</th><th></th></tr></thead>
            <tbody>
              {daftar.data.data.map((m) => (
                <tr key={m.id}>
                  <td className="font-semibold text-primary-dark">{m.no_mo}</td>
                  <td>{m.makloon?.nama_maklon ?? '—'}</td>
                  <td><span className={badgeMo(m.status)}>{labelMo(m)}</span></td>
                  <td className="text-right">{m.anggota.length}</td>
                  <td className="text-right">{kg(String(m.total_kuantum_olah_kg))}</td>
                  <td className="text-right">{kg(String(m.total_hgl_kg))}</td>
                  <td>{m.no_out ?? '—'}</td>
                  <td className="text-right"><Link to={`/mo/${m.id}`} className="text-xs font-semibold text-primary hover:underline">Detail</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {meta && meta.total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
          <span>Menampilkan {meta.from ?? 0}-{meta.to ?? 0} dari {meta.total}</span>
          <div className="flex gap-2">
            <button className="btn btn-ghost" disabled={page <= 1} onClick={() => setPage((n) => Math.max(1, n - 1))}>Sebelumnya</button>
            <span className="badge">Halaman {meta.current_page}/{meta.last_page}</span>
            <button className="btn btn-ghost" disabled={page >= meta.last_page} onClick={() => setPage((n) => n + 1)}>Berikutnya</button>
          </div>
        </div>
      )}
    </main>
  )
}

/** Detail satu MO; aksinya (terbitkan OUT, tolak, kirim ulang, batalkan) ada di MoPengadaanPanel. */
export function MoDetailPage() {
  const { id } = useParams()
  const qc = useQueryClient()
  return (
    <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
      <Link to="/mo" className="text-xs font-semibold text-slate-500 hover:text-primary">← Kembali ke daftar MO</Link>
      <MoPengadaanPanel moId={Number(id)} onChanged={() => void qc.invalidateQueries({ queryKey: ['mo-daftar'] })} />
    </main>
  )
}
