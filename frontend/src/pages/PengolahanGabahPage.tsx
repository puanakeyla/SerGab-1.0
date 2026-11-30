import { useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useAuth } from '../hooks/useAuth'
import { usePengolahanGabah, type PengolahanGabah } from '../hooks/usePengolahanGabah'
import api from '../lib/api'
import { apiErrorMessage } from '../lib/apiError'

type Option = { id: number; nama_maklon: string; kode_gudang?: string; nama_gudang?: string }
type FormFields = Record<string, string>

const HGL_AWAL: FormFields = { makloon_user_id: '', no_nota_timbang: '', tanggal_terima: '', hgl_kg: '', jumlah_karung: '', keterangan: '' }
const LHPK_AWAL: FormFields = { makloon_user_id: '', gudang_id: '', no_lhpk: '', tanggal_lhpk: '', kuantum_olah_kg: '', ka1: '', ka2: '', ka3: '', broken_kg: '', menir_kg: '', katul_kg: '' }
const STATUS: Record<string, string> = { menunggu_review: 'Menunggu tindakan', ditolak: 'Perlu diperbaiki', selesai: 'Selesai', dibatalkan: 'Dibatalkan' }
const TAHAP: Record<string, string> = { gudang: 'Gudang', ub_jastasma: 'UB Jastasma', operasi: 'Operasi', pengadaan: 'Pengadaan', selesai: 'Selesai' }

function angka(values: FormFields, keys: string[]) {
  return Object.fromEntries(keys.map((key) => [key, values[key] === '' ? null : Number(values[key])]))
}

function unggahFoto(id: number, jenis: string, file: File) {
  const form = new FormData()
  form.append('jenis_foto', jenis)
  form.append('foto', file)
  return api.post(`/api/pengolahan-gabah/${id}/foto`, form)
}

export default function PengolahanGabahPage() {
  const { user } = useAuth()
  const role = user?.role.nama_role ?? ''
  const qc = useQueryClient()
  const daftar = usePengolahanGabah()
  const [makloon, setMakloon] = useState<Option[]>([])
  const [gudang, setGudang] = useState<Option[]>([])
  const [awal, setAwal] = useState<FormFields>(role === 'gudang' ? HGL_AWAL : LHPK_AWAL)
  const [fileAwal, setFileAwal] = useState<File | null>(null)
  const [formAktif, setFormAktif] = useState<number | null>(null)
  const [forms, setForms] = useState<Record<number, FormFields>>({})
  const [files, setFiles] = useState<Record<number, File | null>>({})
  const [alasan, setAlasan] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState(false)

  async function muatOpsi() {
    try {
      const [m, g] = await Promise.all([
        api.get<{ data: Option[] }>('/api/makloon-options'),
        api.get<{ data: Option[] }>('/api/gudang-options'),
      ])
      setMakloon(m.data.data)
      setGudang(g.data.data)
    } catch (error) {
      toast.error(apiErrorMessage(error, 'Gagal memuat pilihan Makloon dan Gudang.'))
    }
  }

  async function buat(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const body = role === 'gudang'
        ? { ...awal, makloon_user_id: Number(awal.makloon_user_id), hgl_kg: Number(awal.hgl_kg), jumlah_karung: awal.jumlah_karung ? Number(awal.jumlah_karung) : null }
        : { ...awal, makloon_user_id: Number(awal.makloon_user_id), gudang_id: Number(awal.gudang_id), kuantum_olah_kg: Number(awal.kuantum_olah_kg), ...angka(awal, ['ka1', 'ka2', 'ka3', 'broken_kg', 'menir_kg', 'katul_kg']) }
      const { data } = await api.post<{ data: PengolahanGabah }>('/api/pengolahan-gabah', body)
      if (fileAwal) await unggahFoto(data.data.id, role === 'gudang' ? 'foto_nota_timbang' : 'foto_lhpk', fileAwal)
      toast.success(`${data.data.no_pengolahan} dibuat dan diteruskan ke ${TAHAP[data.data.current_stage]}.`)
      setAwal(role === 'gudang' ? HGL_AWAL : LHPK_AWAL)
      setFileAwal(null)
      await qc.invalidateQueries({ queryKey: ['pengolahan-gabah'] })
    } catch (error) {
      toast.error(apiErrorMessage(error, 'Gagal membuat pengolahan gabah.'))
    } finally {
      setBusy(false)
    }
  }

  async function kirim(p: PengolahanGabah, jenis: 'hgl' | 'lhpk') {
    const form = forms[p.id] ?? (jenis === 'hgl' ? { no_nota_timbang: p.hgl?.no_nota_timbang ?? '', tanggal_terima: p.hgl?.tanggal_terima ?? '', hgl_kg: p.hgl?.hgl_kg ?? '', jumlah_karung: p.hgl?.jumlah_karung?.toString() ?? '', keterangan: p.hgl?.keterangan ?? '' } : { no_lhpk: p.lhpk?.no_lhpk ?? '', tanggal_lhpk: p.lhpk?.tanggal_lhpk ?? '', kuantum_olah_kg: p.lhpk?.kuantum_olah_kg ?? '', ka1: p.lhpk?.ka1 ?? '', ka2: p.lhpk?.ka2 ?? '', ka3: p.lhpk?.ka3 ?? '', broken_kg: p.lhpk?.broken_kg ?? '', menir_kg: p.lhpk?.menir_kg ?? '', katul_kg: p.lhpk?.katul_kg ?? '' })
    setBusy(true)
    try {
      const body = jenis === 'hgl'
        ? { ...form, hgl_kg: Number(form.hgl_kg), jumlah_karung: form.jumlah_karung ? Number(form.jumlah_karung) : null }
        : { ...form, kuantum_olah_kg: Number(form.kuantum_olah_kg), ...angka(form, ['ka1', 'ka2', 'ka3', 'broken_kg', 'menir_kg', 'katul_kg']) }
      const target = jenis === 'hgl' ? 'foto_nota_timbang' : 'foto_lhpk'
      const file = files[p.id]
      const response = await api.patch<{ data: PengolahanGabah }>(`/api/pengolahan-gabah/${p.id}/${jenis}`, body)
      if (file) await unggahFoto(p.id, target, file)
      toast.success(`${p.no_pengolahan} diteruskan ke ${TAHAP[response.data.data.current_stage]}.`)
      setFormAktif(null)
      await qc.invalidateQueries({ queryKey: ['pengolahan-gabah'] })
    } catch (error) {
      toast.error(apiErrorMessage(error, 'Gagal menyimpan data tahap.'))
    } finally {
      setBusy(false)
    }
  }

  async function tolak(p: PengolahanGabah) {
    setBusy(true)
    try {
      const { data } = await api.post<{ data: PengolahanGabah }>(`/api/pengolahan-gabah/${p.id}/tolak`, { alasan: alasan[p.id] })
      toast.success(`${p.no_pengolahan} dikembalikan ke ${TAHAP[data.data.current_stage]}.`)
      setAlasan((current) => ({ ...current, [p.id]: '' }))
      await qc.invalidateQueries({ queryKey: ['pengolahan-gabah'] })
    } catch (error) {
      toast.error(apiErrorMessage(error, 'Gagal menolak pengolahan.'))
    } finally {
      setBusy(false)
    }
  }

  const buatForm = role === 'gudang' || role === 'ub_jastasma'
  const daftarPerluOpsi = makloon.length === 0 || (role === 'ub_jastasma' && gudang.length === 0)

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <header>
        <p className="text-sm font-semibold uppercase tracking-wide text-primary">Modul Pengolahan Gabah</p>
        <h1 className="mt-1 text-3xl font-bold text-slate-900">Alur GDG &amp; UBJ</h1>
        <p className="mt-2 text-sm text-slate-600">Perpindahan tahap diputuskan backend. Form hanya muncul sesuai aksi yang tersedia untuk akunmu.</p>
      </header>

      {buatForm && (
        <section className="panel space-y-4 p-5">
          <div className="flex items-start justify-between gap-4">
            <div><h2 className="text-lg font-semibold">Buat alur {role === 'gudang' ? 'GDG' : 'UBJ'}</h2><p className="text-sm text-slate-500">Setelah disimpan, data masuk ke tahap berikutnya untuk diperiksa.</p></div>
            <button type="button" className="btn-secondary" onClick={() => void muatOpsi()}>Muat pilihan</button>
          </div>
          <form onSubmit={buat} className="grid gap-3 md:grid-cols-2">
            <Field label="Makloon"><select className="input" required value={awal.makloon_user_id} onFocus={() => daftarPerluOpsi && void muatOpsi()} onChange={(e) => setAwal({ ...awal, makloon_user_id: e.target.value })}><option value="">Pilih Makloon</option>{makloon.map((m) => <option key={m.id} value={m.id}>{m.nama_maklon}</option>)}</select></Field>
            {role === 'ub_jastasma' && <Field label="Gudang"><select className="input" required value={awal.gudang_id} onFocus={() => daftarPerluOpsi && void muatOpsi()} onChange={(e) => setAwal({ ...awal, gudang_id: e.target.value })}><option value="">Pilih Gudang</option>{gudang.map((g) => <option key={g.id} value={g.id}>{g.kode_gudang} · {g.nama_gudang}</option>)}</select></Field>}
            {role === 'gudang' ? <HglFields values={awal} onChange={(next) => setAwal(next)} /> : <LhpkFields values={awal} onChange={(next) => setAwal(next)} />}
            <Field label={role === 'gudang' ? 'Foto nota timbang (JPEG/PNG)' : 'Foto LHPK (JPEG/PNG)'}><input className="input" type="file" accept="image/jpeg,image/png" onChange={(e) => setFileAwal(e.target.files?.[0] ?? null)} /></Field>
            <div className="md:col-span-2"><button className="btn-primary" disabled={busy}>{busy ? 'Menyimpan...' : 'Simpan & teruskan'}</button></div>
          </form>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between"><h2 className="text-xl font-semibold">Daftar pengolahan</h2><button className="btn-secondary" onClick={() => void daftar.refetch()}>Segarkan</button></div>
        {daftar.isLoading && <p className="text-sm text-slate-500">Memuat data...</p>}
        {daftar.error && <p className="alert-danger">{apiErrorMessage(daftar.error, 'Gagal memuat daftar pengolahan.')}</p>}
        {daftar.data?.data.map((p) => <article key={p.id} className="panel space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h3 className="font-semibold text-slate-900">{p.no_pengolahan}</h3><p className="text-sm text-slate-500">Alur {p.alur} · {p.makloon?.nama_maklon ?? 'Makloon'} · {p.gudang?.nama_gudang ?? 'Gudang'}</p></div>
            <div className="flex gap-2"><span className="badge">{TAHAP[p.current_stage] ?? p.current_stage}</span><span className={p.status === 'ditolak' ? 'badge-danger' : 'badge'}>{STATUS[p.status] ?? p.status}</span></div>
          </div>
          {p.penolakan_terakhir && p.status === 'ditolak' && <p className="alert-warning">Ditolak oleh {p.penolakan_terakhir.ditolak_oleh.username}: {p.penolakan_terakhir.catatan}</p>}
          <div className="grid gap-3 text-sm text-slate-600 md:grid-cols-3">
            <span>HGL: {p.hgl?.hgl_kg ?? '—'} kg</span><span>Kuantum olah: {p.lhpk?.kuantum_olah_kg ?? '—'} kg</span><span>Rendemen: {p.rendemen === null ? '—' : `${p.rendemen}%`}</span>
          </div>
          {p.aksi_tersedia.some((a) => a === 'isi_hgl' || a === 'isi_lhpk') && <div>
            <button className="btn-primary" onClick={() => setFormAktif(formAktif === p.id ? null : p.id)}>{formAktif === p.id ? 'Tutup form' : `Isi / perbaiki ${p.aksi_tersedia.includes('isi_hgl') ? 'HGL' : 'LHPK'}`}</button>
            {formAktif === p.id && <div className="mt-4 grid gap-3 md:grid-cols-2">
              {p.aksi_tersedia.includes('isi_hgl')
                ? <HglFields values={forms[p.id] ?? { no_nota_timbang: p.hgl?.no_nota_timbang ?? '', tanggal_terima: p.hgl?.tanggal_terima ?? '', hgl_kg: p.hgl?.hgl_kg ?? '', jumlah_karung: p.hgl?.jumlah_karung?.toString() ?? '', keterangan: p.hgl?.keterangan ?? '' }} onChange={(next) => setForms({ ...forms, [p.id]: next })} />
                : <LhpkFields values={forms[p.id] ?? { no_lhpk: p.lhpk?.no_lhpk ?? '', tanggal_lhpk: p.lhpk?.tanggal_lhpk ?? '', kuantum_olah_kg: p.lhpk?.kuantum_olah_kg ?? '', ka1: p.lhpk?.ka1 ?? '', ka2: p.lhpk?.ka2 ?? '', ka3: p.lhpk?.ka3 ?? '', broken_kg: p.lhpk?.broken_kg ?? '', menir_kg: p.lhpk?.menir_kg ?? '', katul_kg: p.lhpk?.katul_kg ?? '' }} onChange={(next) => setForms({ ...forms, [p.id]: next })} />}
              <Field label="Ganti/tambah foto (opsional)"><input className="input" type="file" accept="image/jpeg,image/png" onChange={(e) => setFiles({ ...files, [p.id]: e.target.files?.[0] ?? null })} /></Field>
              <div className="md:col-span-2"><button className="btn-primary" disabled={busy} onClick={() => void kirim(p, p.aksi_tersedia.includes('isi_hgl') ? 'hgl' : 'lhpk')}>{busy ? 'Mengirim...' : 'Simpan & teruskan'}</button></div>
            </div>}
          </div>}
          {p.aksi_tersedia.includes('tolak') && <div className="flex flex-col gap-2 sm:flex-row">
            <textarea className="input min-h-12" minLength={5} maxLength={500} placeholder="Alasan penolakan (5–500 karakter)" value={alasan[p.id] ?? ''} onChange={(e) => setAlasan({ ...alasan, [p.id]: e.target.value })} />
            <button className="btn-secondary text-red-700" disabled={busy || (alasan[p.id] ?? '').trim().length < 5} onClick={() => window.confirm('Tolak dan kembalikan ke tahap sebelumnya?') && void tolak(p)}>Tolak &amp; kembalikan</button>
          </div>}
        </article>)}
        {!daftar.isLoading && daftar.data?.data.length === 0 && <p className="panel p-5 text-sm text-slate-500">Belum ada data pengolahan.</p>}
      </section>
    </main>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="grid gap-1 text-sm font-medium text-slate-700">{label}{children}</label>
}

function HglFields({ values, onChange }: { values: FormFields; onChange: (value: FormFields) => void }) {
  const text = (key: string, label: string, type = 'text') => <Field key={key} label={label}><input className="input" required={['no_nota_timbang', 'tanggal_terima', 'hgl_kg'].includes(key)} type={type} value={values[key] ?? ''} onChange={(e) => onChange({ ...values, [key]: e.target.value })} /></Field>
  return <>{text('no_nota_timbang', 'No. nota timbang')}{text('tanggal_terima', 'Tanggal terima', 'date')}{text('hgl_kg', 'HGL (kg)', 'number')}{text('jumlah_karung', 'Jumlah karung', 'number')}<Field label="Keterangan"><textarea className="input" value={values.keterangan ?? ''} onChange={(e) => onChange({ ...values, keterangan: e.target.value })} /></Field></>
}

function LhpkFields({ values, onChange }: { values: FormFields; onChange: (value: FormFields) => void }) {
  const text = (key: string, label: string, type = 'number', required = false) => <Field key={key} label={label}><input className="input" required={required} type={type} min={type === 'number' ? 0 : undefined} value={values[key] ?? ''} onChange={(e) => onChange({ ...values, [key]: e.target.value })} /></Field>
  return <>{text('no_lhpk', 'No. LHPK', 'text', true)}{text('tanggal_lhpk', 'Tanggal LHPK', 'date', true)}{text('kuantum_olah_kg', 'Kuantum olah (kg)', 'number', true)}{text('ka1', 'KA 1 (%)')}{text('ka2', 'KA 2 (%)')}{text('ka3', 'KA 3 (%)')}{text('broken_kg', 'Broken (kg)')}{text('menir_kg', 'Menir (kg)')}{text('katul_kg', 'Katul (kg)')}</>
}
