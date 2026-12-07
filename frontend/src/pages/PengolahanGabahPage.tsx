import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useAuth } from '../hooks/useAuth'
import { KerjaanChip } from '../components/AntreanKerja'
import ConfirmDialog from '../components/ConfirmDialog'
import { SkeletonMakloonGroups } from '../components/Skeleton'
import { usePengolahanGabah, type PengolahanGabah } from '../hooks/usePengolahanGabah'
import api from '../lib/api'
import { apiErrorMessage } from '../lib/apiError'
import { KERJAAN_CLS, KERJAAN_KETERANGAN, KERJAAN_LABEL, KERJAAN_URUT, type KerjaanId } from '../lib/kerjaanTransaksi'
import { inisialMakloon } from '../lib/namaUser'
import { kg, TAHAP_LABEL } from '../lib/pengolahan'

type GudangOpsi = { id: number; kode_gudang: string; nama_gudang: string }
type Grup = { nama: string; rows: PengolahanGabah[]; gdg: number; ubj: number }

const PER_HALAMAN = 25
const TANPA_MAKLOON = 'Makloon belum diisi'

/** Baris satu halaman dikelompokkan per Makloon (pola daftar transaksi di Dashboard). */
function grupMakloon(rows: PengolahanGabah[]): Grup[] {
  const map = new Map<string, Grup>()
  for (const p of rows) {
    const nama = p.makloon?.nama_maklon ?? TANPA_MAKLOON
    const g = map.get(nama) ?? { nama, rows: [], gdg: 0, ubj: 0 }
    g.rows.push(p)
    if (p.alur === 'GDG') g.gdg += 1
    else g.ubj += 1
    map.set(nama, g)
  }
  return [...map.values()].sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
}

function AlurCount({ alur, n }: { alur: 'GDG' | 'UBJ'; n?: number }) {
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${alur === 'GDG' ? 'bg-primary-tint text-primary' : 'bg-warning-bg text-warning'}`}>{n === undefined ? alur : `${n} ${alur}`}</span>
}

function StatusBaris({ p }: { p: PengolahanGabah }) {
  if (p.kerjaan) return <span className={KERJAAN_CLS[p.kerjaan]}>{KERJAAN_LABEL[p.kerjaan]}</span>
  if (p.status === 'selesai') return <span className="badge-success">Selesai · {p.no_out}</span>
  const awalan = p.status === 'ditolak' ? 'Dikembalikan ke' : p.status === 'draft' ? 'Draft di' : 'Di'
  return <span className={p.status === 'ditolak' ? 'badge-danger' : 'badge'}>{awalan} {TAHAP_LABEL[p.current_stage] ?? p.current_stage}</span>
}

export default function PengolahanGabahPage() {
  const { user } = useAuth()
  const role = user?.role.nama_role ?? ''
  const navigate = useNavigate()
  const [alur, setAlur] = useState<'semua' | 'GDG' | 'UBJ'>('semua')
  const [giliran, setGiliran] = useState(true)
  const [kerjaan, setKerjaan] = useState<'semua' | KerjaanId>('semua')
  const [cariInput, setCariInput] = useState('')
  const [cari, setCari] = useState('')
  const [page, setPage] = useState(1)
  useEffect(() => {
    const t = window.setTimeout(() => { setCari(cariInput.trim()); setPage(1) }, 300)
    return () => window.clearTimeout(t)
  }, [cariInput])
  const daftar = usePengolahanGabah({
    alur: alur === 'semua' ? undefined : alur,
    giliran,
    kerjaan: kerjaan === 'semua' ? undefined : kerjaan,
    q: cari,
    page,
    per_page: PER_HALAMAN,
  })
  const hitung = daftar.data?.hitung
  const meta = daftar.data?.meta
  const grup = grupMakloon(daftar.data?.data ?? [])
  const [gudangDipilih, setGudangDipilih] = useState<GudangOpsi | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const buatForm = role === 'gudang' || role === 'ub_jastasma'
  // Gudang aktif dari master Data Gudang (admin).
  const opsiGudang = useQuery({
    meta: { galatSendiri: true },
    queryKey: ['gudang-options'],
    enabled: buatForm,
    queryFn: async () => (await api.get<{ data: GudangOpsi[] }>('/api/gudang-options')).data.data,
  })

  // Pola sama dengan buat transaksi TJP/MPP: nomor terbit sebagai draft, lalu data tahap
  // pertama (Makloon, HGL/LHPK, foto) diisi langsung di halaman detail.
  async function buat() {
    if (!gudangDipilih) return
    setBusy(true)
    setError(null)
    try {
      const { data } = await api.post<{ data: PengolahanGabah }>('/api/pengolahan-gabah', { gudang_id: gudangDipilih.id })
      toast.success(`${data.data.no_pengolahan} dibuat. Lengkapi data ${TAHAP_LABEL[data.data.current_stage]}.`)
      navigate(`/pengolahan-gabah/${data.data.id}`)
    } catch (e) {
      setError(apiErrorMessage(e, 'Gagal membuat pengolahan gabah.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
      <header>
        <Link to="/dashboard" className="text-xs font-semibold text-slate-500 hover:text-primary">← Kembali ke dashboard</Link>
        <h1 className="section-title mt-4 text-base">Alur Pengolahan</h1>
        <p className="page-subtitle mt-2">Rantai hasil olah: Gudang, UB Jastasma, Operasi, lalu Pengadaan menerbitkan Nomor OUT.</p>
      </header>

      {buatForm && (
        <section className="panel space-y-4 p-5">
          <div>
            <h2 className="text-lg font-semibold">Buat pengolahan {role === 'gudang' ? 'GDG' : 'UBJ'}</h2>
            <p className="text-sm text-slate-500">Pilih gudang. Nomor pengolahan langsung terbit, lalu Anda diarahkan ke halaman detail untuk mengisi data {role === 'gudang' ? 'Gudang' : 'UB Jastasma'}.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {opsiGudang.isLoading && <p className="text-sm text-slate-500">Memuat gudang...</p>}
            {opsiGudang.error && <p className="alert-danger">{apiErrorMessage(opsiGudang.error, 'Gagal memuat daftar gudang.')}</p>}
            {opsiGudang.data?.length === 0 && <p className="text-sm text-slate-500">Belum ada gudang aktif. Minta admin menambahkannya di menu Data Gudang.</p>}
            {opsiGudang.data?.map((g) => <button key={g.id} type="button" onClick={() => setGudangDipilih(g)} className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-left transition hover:border-primary hover:bg-white">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{g.kode_gudang}</div>
              <div className="mt-1 font-medium text-slate-900">{g.nama_gudang}</div>
              <div className="mt-2 text-xs font-semibold text-primary">+ Buat pengolahan di sini</div>
            </button>)}
          </div>
        </section>
      )}

      <ConfirmDialog
        open={!!gudangDipilih}
        title={`Buat pengolahan ${role === 'gudang' ? 'GDG' : 'UBJ'} baru?`}
        description={<>Gudang <strong>{gudangDipilih?.nama_gudang}</strong>. Nomor pengolahan langsung diterbitkan, lalu Anda mengisi datanya di halaman detail.</>}
        confirmLabel="Buat & isi data"
        loading={busy}
        error={error}
        onCancel={() => { setGudangDipilih(null); setError(null) }}
        onConfirm={() => void buat()}
      />

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex rounded-lg bg-primary-tint p-1 text-xs font-semibold text-primary" role="group" aria-label="Alur">
              {(['semua', 'GDG', 'UBJ'] as const).map((item) => (
                <button key={item} type="button" aria-pressed={alur === item} onClick={() => { setAlur(item); setPage(1) }} className={'rounded px-4 py-2 ' + (alur === item ? 'bg-white shadow-sm' : 'hover:bg-white/60')}>
                  {item === 'semua' ? 'Semua' : item}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              <input type="checkbox" className="h-4 w-4 accent-primary" checked={giliran} onChange={(e) => { setGiliran(e.target.checked); setPage(1) }} />
              Hanya giliran saya
            </label>
          </div>
          <input className="input w-full bg-white md:w-80" value={cariInput} onChange={(e) => setCariInput(e.target.value)} placeholder="Cari ID, makloon, No. LHPK" aria-label="Cari pengolahan" />
        </div>

        {/* Chip kosong disembunyikan (pola Dashboard); yang aktif tetap tampil walau nol. */}
        <div className="flex flex-wrap gap-2">
          <KerjaanChip label="Semua" jumlah={hitung?.semua ?? 0} aktif={kerjaan === 'semua'} onClick={() => { setKerjaan('semua'); setPage(1) }} />
          {KERJAAN_URUT.filter((id) => (hitung?.[id] ?? 0) > 0 || kerjaan === id).map((id) => (
            <KerjaanChip key={id} label={KERJAAN_LABEL[id]} jumlah={hitung?.[id] ?? 0} aktif={kerjaan === id} onClick={() => { setKerjaan(id); setPage(1) }} />
          ))}
        </div>
        {kerjaan !== 'semua' && <p className="page-subtitle">{KERJAAN_KETERANGAN[kerjaan]}</p>}

        {daftar.isLoading && <SkeletonMakloonGroups />}
        {daftar.error && <p className="alert-danger">{apiErrorMessage(daftar.error, 'Gagal memuat daftar pengolahan.')}</p>}
        {!daftar.isLoading && !daftar.error && grup.length === 0 && <p className="panel px-4 py-3 text-sm text-slate-500">{giliran ? 'Tidak ada pengolahan yang menunggu Anda untuk filter ini.' : 'Tidak ada pengolahan untuk filter ini.'}</p>}

        {grup.map((g) => (
          <details key={g.nama} className="group panel overflow-hidden">
            <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
              <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-lg bg-primary-tint text-xs font-bold text-primary transition-colors group-open:bg-primary group-open:text-white">{g.nama === TANPA_MAKLOON ? '—' : inisialMakloon(g.nama)}</span>
              <div className="min-w-0 flex-1 truncate text-sm font-semibold text-primary-dark">{g.nama}</div>
              <div className="flex shrink-0 items-center gap-2">
                {g.gdg > 0 && <AlurCount alur="GDG" n={g.gdg} />}
                {g.ubj > 0 && <AlurCount alur="UBJ" n={g.ubj} />}
                <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-90"><path d="M7 5l6 5-6 5V5z" /></svg>
              </div>
            </summary>
            <div className="overflow-x-auto border-t border-border bg-surface">
              <table className="w-full text-sm">
                <thead className="text-left text-[0.68rem] font-bold uppercase tracking-wide text-muted">
                  <tr><th className="py-2 pl-16 pr-4">ID Pengolahan</th><th className="px-4">Alur</th><th className="px-4">Status</th><th className="px-4">Gudang</th><th className="px-4">No. LHPK</th><th className="px-4 text-right">HGL</th><th className="px-4"></th></tr>
                </thead>
                <tbody>
                  {g.rows.map((p) => (
                    <tr key={p.id} className="border-t border-border/60">
                      <td className="py-2.5 pl-16 pr-4 font-semibold text-primary-dark">{p.no_pengolahan}</td>
                      <td className="px-4"><AlurCount alur={p.alur} /></td>
                      <td className="px-4"><StatusBaris p={p} /></td>
                      <td className="px-4 text-slate-600">{p.gudang?.nama_gudang ?? '—'}</td>
                      <td className="px-4 text-slate-600">{p.lhpk?.no_lhpk ?? '—'}</td>
                      <td className="px-4 text-right text-slate-600">{kg(p.hgl?.hgl_kg)}</td>
                      <td className="px-4 text-right"><Link to={`/pengolahan-gabah/${p.id}`} className={p.kerjaan ? 'btn btn-primary px-3 py-1.5 text-xs' : 'text-xs font-semibold text-primary hover:underline'}>{p.kerjaan ? 'Buka' : 'Detail'}</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        ))}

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
      </section>
    </main>
  )
}
