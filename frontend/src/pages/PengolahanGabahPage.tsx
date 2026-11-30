import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useAuth } from '../hooks/useAuth'
import ConfirmDialog from '../components/ConfirmDialog'
import { usePengolahanGabah, type PengolahanGabah } from '../hooks/usePengolahanGabah'
import api from '../lib/api'
import { apiErrorMessage } from '../lib/apiError'
import { kg, TAHAP_LABEL } from '../lib/pengolahan'

type GudangOpsi = { id: number; kode_gudang: string; nama_gudang: string }

export default function PengolahanGabahPage() {
  const { user } = useAuth()
  const role = user?.role.nama_role ?? ''
  const navigate = useNavigate()
  const daftar = usePengolahanGabah()
  const [gudangDipilih, setGudangDipilih] = useState<GudangOpsi | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const buatForm = role === 'gudang' || role === 'ub_jastasma'
  // Gudang aktif dari master Data Gudang (admin).
  const opsiGudang = useQuery({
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
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <header>
        <p className="text-sm font-semibold uppercase tracking-wide text-primary">Modul Pengolahan Gabah</p>
        <h1 className="mt-1 text-3xl font-bold text-slate-900">Alur GDG &amp; UBJ</h1>
        <p className="mt-2 text-sm text-slate-600">GDG: Gudang → UB Jastasma → Operasi → Pengadaan. UBJ: UB Jastasma → Gudang → Operasi → Pengadaan. Buka detail untuk menerima, menolak, atau mengisi data tahap Anda.</p>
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
        <div className="flex items-center justify-between"><h2 className="text-xl font-semibold">Daftar pengolahan</h2><button className="btn-secondary" onClick={() => void daftar.refetch()}>Segarkan</button></div>
        {daftar.isLoading && <p className="text-sm text-slate-500">Memuat data...</p>}
        {daftar.error && <p className="alert-danger">{apiErrorMessage(daftar.error, 'Gagal memuat daftar pengolahan.')}</p>}
        {daftar.data?.data.map((p) => {
          const perluTindakan = p.aksi_tersedia.length > 0
          const selesai = p.tahapan.filter((t) => t.status === 'diterima').length
          return <article key={p.id} className={`panel space-y-3 p-5 ${perluTindakan ? 'ring-1 ring-accent/40' : ''}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><h3 className="font-semibold text-slate-900">{p.no_pengolahan}</h3><p className="text-sm text-slate-500">Alur {p.alur} · {p.makloon?.nama_maklon ?? 'Makloon'} · {p.gudang?.nama_gudang ?? 'Gudang'}</p></div>
              <div className="flex flex-wrap gap-2">
                <span className="badge">{selesai}/{p.tahapan.length} tahap</span>
                <span className={p.status === 'ditolak' ? 'badge-danger' : 'badge'}>{p.status === 'selesai' ? `Selesai · ${p.no_out}` : `${p.status === 'ditolak' ? 'Dikembalikan ke' : 'Aktif:'} ${TAHAP_LABEL[p.current_stage] ?? p.current_stage}`}</span>
              </div>
            </div>
            {p.penolakan_terakhir && p.status === 'ditolak' && <p className="alert-warning">Ditolak oleh {p.penolakan_terakhir.ditolak_oleh.username}: {p.penolakan_terakhir.catatan}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="grid gap-x-6 text-sm text-slate-600 sm:grid-cols-3">
                <span>HGL: {kg(p.hgl?.hgl_kg)}</span><span>Kuantum olah: {kg(p.lhpk?.kuantum_olah_kg)}</span><span>Rendemen: {p.rendemen === null ? '—' : `${p.rendemen}%`}</span>
              </div>
              <Link to={`/pengolahan-gabah/${p.id}`} className={perluTindakan ? 'btn btn-primary' : 'btn btn-ghost border border-border'}>{perluTindakan ? 'Giliran Anda · buka' : 'Lihat detail'}</Link>
            </div>
          </article>
        })}
        {!daftar.isLoading && daftar.data?.data.length === 0 && <p className="panel p-5 text-sm text-slate-500">Belum ada data pengolahan.</p>}
      </section>
    </main>
  )
}
