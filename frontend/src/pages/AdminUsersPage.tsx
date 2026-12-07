import { useDeferredValue, useState, type ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import api from '../lib/api'
import { useAuth } from '../hooks/useAuth'
import { useAdminRoles, useAdminUsers, type AdminUser, type FilterAkun, type Role } from '../hooks/useAdminUsers'
import { Skeleton } from '../components/Skeleton'
import ConfirmDialog from '../components/ConfirmDialog'
import FormHero from '../components/FormHero'
import KabupatenSelect from '../components/KabupatenSelect'
import { useAturJatah, useJatahKoreksi } from '../hooks/useKoreksi'
import { DATA_MILIK, JATAH_MAKS, jatahValid, KOREKSI_DATA_CONTOH } from '../lib/koreksi'

type ImportResult = {
  created: number
  updated: number
  errors: { baris: number; pesan: string }[]
  default_password: string
}

type AkunForm = {
  username: string
  password: string
  password_confirmation: string
  role_id: string
  nama_maklon: string
  kecamatan: string
  kabupaten: string
}

const FORM_KOSONG: AkunForm = { username: '', password: '', password_confirmation: '', role_id: '', nama_maklon: '', kecamatan: '', kabupaten: '' }

/** Label, singkatan tugas, dan warna lencana tiap peran. Urutan = urutan alur kerja. */
const PERAN: Record<string, { label: string; tugas: string; warna: string }> = {
  admin: { label: 'Administrator', tugas: 'Mengelola akun, master data, dan memantau seluruh alur.', warna: 'bg-primary-dark text-white' },
  jemput_pangan: { label: 'Jemput Pangan', tugas: 'Membuat transaksi TJP dan mengisi data penjemputan.', warna: 'bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-200' },
  makloon: { label: 'Makloon', tugas: 'Mitra pengolah: membuat MPP dan mengisi data penerimaan gabah.', warna: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200' },
  ub_jastasma: { label: 'UB Jastasma', tugas: 'Memeriksa transaksi dan mengisi LHPK pengolahan.', warna: 'bg-teal-50 text-teal-700 ring-1 ring-inset ring-teal-200' },
  gudang: { label: 'Gudang', tugas: 'Mengisi data masuk gudang (HGL) dan nota timbang.', warna: 'bg-lime-50 text-lime-800 ring-1 ring-inset ring-lime-200' },
  operasi: { label: 'Operasi', tugas: 'Memeriksa HGL & LHPK, menggabungkan MO, mengatur jaminan makloon.', warna: 'bg-orange-50 text-orange-700 ring-1 ring-inset ring-orange-200' },
  pengadaan: { label: 'Pengadaan', tugas: 'Mengelola PO, No. IN, dan menyetujui MO.', warna: 'bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-200' },
  keuangan: { label: 'Keuangan', tugas: 'Mereview PO dan mencatat pembayaran.', warna: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200' },
}
const URUTAN_PERAN = Object.keys(PERAN)
const peran = (nama: string) => PERAN[nama] ?? { label: nama.replaceAll('_', ' '), tugas: '', warna: 'bg-slate-100 text-slate-600' }
const urutkanRole = (roles: Role[] = []) => [...roles].sort((a, b) => (URUTAN_PERAN.indexOf(a.nama_role) + 99) % 99 - (URUTAN_PERAN.indexOf(b.nama_role) + 99) % 99)

function errorMessage(error: unknown) {
  const data = (error as { response?: { data?: { message?: string; errors?: Record<string, string[]> } } } | null)?.response?.data
  return Object.values(data?.errors ?? {})[0]?.[0] ?? data?.message ?? 'Terjadi kesalahan. Periksa input lalu coba lagi.'
}

type Dialog =
  | { jenis: 'akun'; target: AdminUser | null }
  | { jenis: 'peran'; target: AdminUser }
  | { jenis: 'password'; target: AdminUser }
  | { jenis: 'status'; target: AdminUser }

export default function AdminUsersPage() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const [page, setPage] = useState(1)
  const [filter, setFilterState] = useState<Required<FilterAkun>>({ q: '', role: '', status: 'aktif' })
  const q = useDeferredValue(filter.q.trim())
  const setFilter = (ubah: Partial<FilterAkun>) => {
    setPage(1)
    setFilterState((f) => ({ ...f, ...ubah }))
  }
  const { data, isLoading, isFetching } = useAdminUsers(page, 20, { ...filter, q })
  const { data: roles } = useAdminRoles()
  const [dialog, setDialog] = useState<Dialog | null>(null)

  const segarkan = () => qc.invalidateQueries({ queryKey: ['admin-users'] })

  const aksesMutation = useMutation({
    mutationFn: ({ target, buka }: { target: AdminUser; buka: boolean }) => api.patch(`/api/admin/users/${target.id}/akses-edit`, { buka }),
    onSuccess: (_d, { target, buka }) => {
      toast.success(`Akses perbaikan ${target.username} ${buka ? 'dibuka' : 'dikunci'}.`)
      void segarkan()
    },
    onError: (err) => toast.error(errorMessage(err)),
  })

  if (user?.role.nama_role !== 'admin') return <Navigate to="/" replace />

  const users = data?.items ?? []
  const meta = data?.meta
  const hitung = data?.hitung
  const totalAktif = Object.values(hitung?.per_role ?? {}).reduce((a, n) => a + n, 0)

  return (
    <div className="min-h-screen bg-surface">
      <FormHero title="Kelola Akun" subtitle="Tambah akun petugas & mitra, tetapkan perannya, dan atur status akses." badge="Administrator" />

      <div className="relative mx-auto -mt-16 max-w-7xl space-y-5 px-6 pb-16">
        {/* Ringkasan per peran: klik untuk menyaring tabel. */}
        <section className="panel p-4">
          <div className="flex gap-2 overflow-x-auto pb-1">
            <KartuPeran label="Semua aktif" angka={totalAktif} aktif={filter.status === 'aktif' && !filter.role} onClick={() => setFilter({ role: '', status: 'aktif' })} />
            {urutkanRole(roles).map((r) => (
              <KartuPeran key={r.id} label={peran(r.nama_role).label} angka={hitung?.per_role[r.nama_role] ?? 0} aktif={filter.role === r.nama_role} onClick={() => setFilter({ role: filter.role === r.nama_role ? '' : r.nama_role, status: 'aktif' })} />
            ))}
            <KartuPeran label="Nonaktif" angka={hitung?.nonaktif ?? 0} bahaya aktif={filter.status === 'nonaktif'} onClick={() => setFilter({ role: '', status: filter.status === 'nonaktif' ? 'aktif' : 'nonaktif' })} />
          </div>
        </section>

        <section className="panel overflow-hidden">
          <div className="flex flex-wrap items-end gap-3 border-b border-border bg-white px-6 py-4">
            <label className="block min-w-56 flex-1">
              <span className="label">Cari akun</span>
              <input className="input" placeholder="Username atau nama makloon" value={filter.q} onChange={(e) => setFilter({ q: e.target.value })} />
            </label>
            <label className="block w-48">
              <span className="label">Peran</span>
              <select className="input" value={filter.role} onChange={(e) => setFilter({ role: e.target.value })}>
                <option value="">Semua peran</option>
                {urutkanRole(roles).map((r) => <option key={r.id} value={r.nama_role}>{peran(r.nama_role).label}</option>)}
              </select>
            </label>
            <div role="radiogroup" aria-label="Status akun" className="flex h-10 overflow-hidden rounded-lg border border-border text-xs font-semibold">
              {(['aktif', 'nonaktif', 'semua'] as const).map((st) => (
                <button key={st} type="button" role="radio" aria-checked={filter.status === st} onClick={() => setFilter({ status: st })} className={`px-3 capitalize ${filter.status === st ? 'bg-primary text-white' : 'bg-white text-slate-600 hover:bg-surface'}`}>{st}</button>
              ))}
            </div>
            <button type="button" className="btn btn-primary ml-auto h-10" onClick={() => setDialog({ jenis: 'akun', target: null })}>+ Tambah akun</button>
          </div>

          {KOREKSI_DATA_CONTOH && <p className="border-b border-border bg-warning-bg px-6 py-2 text-xs text-warning">Kolom jatah koreksi masih data contoh: belum tersambung ke server dan hilang saat halaman dimuat ulang.</p>}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-sm">
              <thead className="bg-primary-tint text-left text-primary-dark">
                <tr>
                  {['Akun', 'Peran', 'Wilayah', 'Status', 'Jatah koreksi', ''].map((h) => <th key={h} className="px-5 py-3 text-xs font-bold uppercase tracking-wide">{h}</th>)}
                </tr>
              </thead>
              <tbody className={`divide-y divide-border bg-white ${isFetching && !isLoading ? 'opacity-60' : ''}`}>
                {isLoading && Array.from({ length: 5 }, (_, i) => <tr key={i}><td className="px-5 py-4" colSpan={6}><Skeleton className="h-4 w-full" /></td></tr>)}
                {!isLoading && users.length === 0 && <tr><td className="px-5 py-10 text-center text-muted" colSpan={6}>Tidak ada akun yang cocok.</td></tr>}
                {users.map((target) => {
                  const p = peran(target.role.nama_role)
                  const diriSendiri = target.id === user.id
                  const aksesTerbuka = target.akses_edit_dibuka_at !== null
                  return (
                    <tr key={target.id} className={`align-middle ${aksesTerbuka ? 'bg-danger-bg/50' : 'hover:bg-surface'} ${target.is_active ? '' : 'text-muted'}`}>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary-tint text-xs font-black uppercase text-primary-dark">{(target.nama_maklon ?? target.username).slice(0, 2)}</span>
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-primary-dark">{target.nama_maklon ?? target.username}{diriSendiri && <span className="ml-1.5 text-xs font-normal text-muted">(Anda)</span>}</div>
                            {target.nama_maklon && <div className="truncate text-xs text-muted">@{target.username}</div>}
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3"><span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-bold ${p.warna}`}>{p.label}</span></td>
                      <td className="px-5 py-3 text-xs text-slate-600">{[target.kecamatan, target.kabupaten].filter(Boolean).join(', ') || '—'}</td>
                      <td className="px-5 py-3">
                        <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${target.is_active ? 'text-success' : 'text-danger'}`}>
                          <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${target.is_active ? 'bg-success' : 'bg-danger'}`} />{target.is_active ? 'Aktif' : 'Nonaktif'}
                        </span>
                        {aksesTerbuka && <div className="mt-0.5 text-[0.68rem] font-semibold text-danger">Akses perbaikan terbuka</div>}
                      </td>
                      <td className="px-5 py-3">{DATA_MILIK[target.role.nama_role] && target.is_active ? <JatahKoreksiCell target={target} /> : <span className="text-xs text-muted">—</span>}</td>
                      <td className="px-5 py-3">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Aksi onClick={() => setDialog({ jenis: 'akun', target })}>Ubah</Aksi>
                          {!diriSendiri && <Aksi onClick={() => setDialog({ jenis: 'peran', target })}>Peran</Aksi>}
                          <Aksi onClick={() => setDialog({ jenis: 'password', target })}>Password</Aksi>
                          {target.role.nama_role !== 'admin' && target.is_active && (
                            <Aksi bahaya={aksesTerbuka} disabled={aksesMutation.isPending} title={aksesTerbuka ? 'Kunci kembali akses perbaikan' : 'Izinkan memperbaiki data tahapnya yang sudah terkunci (sekali simpan)'} onClick={() => aksesMutation.mutate({ target, buka: !aksesTerbuka })}>
                              {aksesTerbuka ? 'Kunci akses' : 'Buka akses'}
                            </Aksi>
                          )}
                          {!diriSendiri && <Aksi bahaya={target.is_active} onClick={() => setDialog({ jenis: 'status', target })}>{target.is_active ? 'Nonaktifkan' : 'Aktifkan'}</Aksi>}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {meta && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-white px-6 py-4 text-sm text-muted">
              <span>{meta.total ? `Menampilkan ${meta.from}–${meta.to} dari ${meta.total} akun` : 'Tidak ada akun'}</span>
              {meta.last_page > 1 && (
                <div className="flex items-center gap-2">
                  <button className="btn btn-ghost" disabled={page <= 1} onClick={() => setPage((v) => Math.max(1, v - 1))}>Sebelumnya</button>
                  <span className="badge">Halaman {meta.current_page}/{meta.last_page}</span>
                  <button className="btn btn-ghost" disabled={page >= meta.last_page} onClick={() => setPage((v) => v + 1)}>Berikutnya</button>
                </div>
              )}
            </div>
          )}
        </section>

        <ImportMakloon onSelesai={() => { setPage(1); void segarkan() }} />
      </div>

      {dialog?.jenis === 'akun' && <AkunDialog target={dialog.target} roles={urutkanRole(roles)} onTutup={() => setDialog(null)} />}
      {dialog?.jenis === 'peran' && <PeranDialog target={dialog.target} roles={urutkanRole(roles)} onTutup={() => setDialog(null)} />}
      {dialog?.jenis === 'password' && <PasswordDialog target={dialog.target} onTutup={() => setDialog(null)} />}
      {dialog?.jenis === 'status' && <StatusDialog target={dialog.target} onTutup={() => setDialog(null)} />}
    </div>
  )
}

function KartuPeran({ label, angka, aktif, bahaya, onClick }: { label: string; angka: number; aktif: boolean; bahaya?: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={aktif} onClick={onClick} className={`min-w-28 shrink-0 rounded-xl border px-4 py-2.5 text-left transition-colors ${aktif ? 'border-primary bg-primary text-white' : 'border-border bg-white hover:border-primary'}`}>
      <div className={`text-xl font-black tabular-nums ${aktif ? '' : bahaya && angka > 0 ? 'text-danger' : 'text-primary-dark'}`}>{angka}</div>
      <div className={`text-[0.7rem] font-semibold ${aktif ? 'text-white/80' : 'text-muted'}`}>{label}</div>
    </button>
  )
}

function Aksi({ children, bahaya, ...rest }: { children: ReactNode; bahaya?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...rest} className={`rounded-md border px-2.5 py-1 text-xs font-bold transition-colors disabled:opacity-50 ${bahaya ? 'border-danger/30 bg-danger-bg text-danger hover:bg-danger hover:text-white' : 'border-border bg-white text-primary-dark hover:border-primary hover:bg-primary-tint'}`}>
      {children}
    </button>
  )
}

function useSimpanAkun(onSukses: () => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ target, body }: { target: AdminUser | null; body: Record<string, unknown> }) =>
      target ? api.patch(`/api/admin/users/${target.id}`, body) : api.post('/api/admin/users', body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin-users'] })
      void qc.invalidateQueries({ queryKey: ['makloon-options'] })
      onSukses()
    },
  })
}

/** Tambah akun (termasuk memilih peran) atau ubah identitas akun. Peran akun lama diganti lewat PeranDialog. */
function AkunDialog({ target, roles, onTutup }: { target: AdminUser | null; roles: Role[]; onTutup: () => void }) {
  const [form, setForm] = useState<AkunForm>(() => target
    ? { ...FORM_KOSONG, username: target.username, role_id: String(target.role_id), nama_maklon: target.nama_maklon ?? '', kecamatan: target.kecamatan ?? '', kabupaten: target.kabupaten ?? '' }
    : FORM_KOSONG)
  const set = (ubah: Partial<AkunForm>) => setForm((f) => ({ ...f, ...ubah }))
  const simpan = useSimpanAkun(() => {
    toast.success(target ? `Akun ${form.username} diperbarui.` : `Akun ${form.username} dibuat.`)
    onTutup()
  })
  const role = roles.find((r) => String(r.id) === form.role_id)
  const isMakloon = role?.nama_role === 'makloon'
  const passwordCocok = form.password === form.password_confirmation
  const lengkap = form.username.trim() && form.role_id && (!isMakloon || form.nama_maklon.trim()) && (target || (form.password.length >= 8 && passwordCocok))

  return (
    <ConfirmDialog
      open
      title={target ? `Ubah akun ${target.username}` : 'Tambah akun'}
      description={target ? 'Ubah identitas dan wilayah akun. Untuk mengganti peran gunakan tombol Peran.' : 'Akun baru langsung aktif dan bisa dipakai login di web maupun HP.'}
      confirmLabel={simpan.isPending ? 'Menyimpan...' : target ? 'Simpan perubahan' : 'Buat akun'}
      loading={simpan.isPending}
      confirmDisabled={!lengkap}
      error={simpan.error ? errorMessage(simpan.error) : null}
      onCancel={onTutup}
      onConfirm={() => simpan.mutate({
        target,
        body: {
          username: form.username.trim(),
          ...(target ? {} : { role_id: Number(form.role_id), password: form.password, password_confirmation: form.password_confirmation }),
          nama_maklon: isMakloon ? form.nama_maklon.trim() : null,
          kecamatan: form.kecamatan || null,
          kabupaten: form.kabupaten || null,
        },
      })}
    >
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="label">Username</span>
          <input className="input" autoFocus autoComplete="off" value={form.username} onChange={(e) => set({ username: e.target.value })} />
        </label>
        {!target && (
          <label className="block">
            <span className="label">Peran</span>
            <select className="input" value={form.role_id} onChange={(e) => set({ role_id: e.target.value })}>
              <option value="">Pilih peran</option>
              {roles.map((r) => <option key={r.id} value={r.id}>{peran(r.nama_role).label}</option>)}
            </select>
          </label>
        )}
        {role && <p className="text-xs text-slate-500 sm:col-span-2">{peran(role.nama_role).tugas}</p>}
        {isMakloon && (
          <label className="block sm:col-span-2">
            <span className="label">Nama makloon</span>
            <input className="input" value={form.nama_maklon} onChange={(e) => set({ nama_maklon: e.target.value })} />
          </label>
        )}
        <label className="block">
          <span className="label">Kecamatan</span>
          <input className="input" value={form.kecamatan} onChange={(e) => set({ kecamatan: e.target.value })} />
        </label>
        <label className="block">
          <span className="label">Kabupaten</span>
          <KabupatenSelect required={false} value={form.kabupaten} onChange={(v) => set({ kabupaten: v })} />
        </label>
        {!target && (
          <>
            <label className="block">
              <span className="label">Password</span>
              <input className="input" type="password" autoComplete="new-password" value={form.password} onChange={(e) => set({ password: e.target.value })} />
              <span className="mt-1 block text-[0.7rem] text-muted">Minimal 8 karakter.</span>
            </label>
            <label className="block">
              <span className="label">Ulangi password</span>
              <input className="input" type="password" autoComplete="new-password" value={form.password_confirmation} onChange={(e) => set({ password_confirmation: e.target.value })} />
              {!passwordCocok && form.password_confirmation && <span className="mt-1 block text-[0.7rem] text-danger">Password belum sama.</span>}
            </label>
          </>
        )}
      </div>
    </ConfirmDialog>
  )
}

/** Penetapan peran: kartu peran + menu yang didapat, lalu konfirmasi peran lama → baru. */
function PeranDialog({ target, roles, onTutup }: { target: AdminUser; roles: Role[]; onTutup: () => void }) {
  const [roleId, setRoleId] = useState(String(target.role_id))
  const [namaMaklon, setNamaMaklon] = useState(target.nama_maklon ?? '')
  const simpan = useSimpanAkun(() => {
    toast.success(`Peran ${target.username} menjadi ${peran(baru?.nama_role ?? '').label}.`)
    onTutup()
  })
  const baru = roles.find((r) => String(r.id) === roleId)
  const lama = peran(target.role.nama_role)
  const keMakloon = baru?.nama_role === 'makloon'
  const berubah = roleId !== String(target.role_id)

  return (
    <ConfirmDialog
      open
      title={`Tetapkan peran · ${target.nama_maklon ?? target.username}`}
      description={<>Peran menentukan menu dan aksi yang bisa dipakai akun ini di web & HP. Peran saat ini: <strong>{lama.label}</strong>.</>}
      confirmLabel={simpan.isPending ? 'Menyimpan...' : berubah ? `Ganti ke ${peran(baru?.nama_role ?? '').label}` : 'Tidak ada perubahan'}
      loading={simpan.isPending}
      confirmDisabled={!berubah || (keMakloon && !namaMaklon.trim())}
      error={simpan.error ? errorMessage(simpan.error) : null}
      onCancel={onTutup}
      onConfirm={() => simpan.mutate({ target, body: { role_id: Number(roleId), nama_maklon: keMakloon ? namaMaklon.trim() : null } })}
    >
      <div role="radiogroup" aria-label="Peran" className="mt-4 grid max-h-[50vh] gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
        {roles.map((r) => {
          const p = peran(r.nama_role)
          const dipilih = String(r.id) === roleId
          return (
            <button key={r.id} type="button" role="radio" aria-checked={dipilih} onClick={() => setRoleId(String(r.id))} className={`rounded-xl border p-3 text-left transition-colors ${dipilih ? 'border-primary bg-primary-tint ring-2 ring-primary/30' : 'border-border bg-white hover:border-primary'}`}>
              <div className="flex items-center justify-between gap-2">
                <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${p.warna}`}>{p.label}</span>
                {String(r.id) === String(target.role_id) && <span className="text-[0.65rem] font-bold uppercase text-muted">Saat ini</span>}
              </div>
              <p className="mt-1.5 text-xs text-slate-600">{p.tugas}</p>
              {!!r.menu_web?.length && <p className="mt-1.5 text-[0.68rem] text-muted"><strong>Web:</strong> {r.menu_web.join(', ')}</p>}
              {!!r.menu_mobile?.length && <p className="text-[0.68rem] text-muted"><strong>HP:</strong> {r.menu_mobile.join(', ')}</p>}
            </button>
          )
        })}
      </div>
      {keMakloon && berubah && (
        <label className="mt-3 block">
          <span className="label">Nama makloon (wajib untuk peran Makloon)</span>
          <input className="input" value={namaMaklon} onChange={(e) => setNamaMaklon(e.target.value)} />
        </label>
      )}
      {berubah && target.role.nama_role === 'makloon' && <p className="mt-3 text-xs text-warning">Nama makloon akan dihapus dari akun ini karena perannya bukan Makloon lagi.</p>}
    </ConfirmDialog>
  )
}

function PasswordDialog({ target, onTutup }: { target: AdminUser; onTutup: () => void }) {
  const [password, setPassword] = useState('')
  const [ulang, setUlang] = useState('')
  const reset = useMutation({
    mutationFn: () => api.patch(`/api/admin/users/${target.id}/reset-password`, { password, password_confirmation: ulang }),
    onSuccess: () => {
      toast.success(`Password ${target.username} diganti.`)
      onTutup()
    },
  })
  return (
    <ConfirmDialog
      open
      title={`Reset password ${target.username}`}
      description="Sampaikan password baru ke pemilik akun. Password lama langsung tidak berlaku."
      confirmLabel="Simpan password"
      loading={reset.isPending}
      confirmDisabled={password.length < 8 || password !== ulang}
      error={reset.error ? errorMessage(reset.error) : null}
      onCancel={onTutup}
      onConfirm={() => reset.mutate()}
    >
      <div className="mt-4 grid gap-3">
        <label className="block"><span className="label">Password baru (min. 8 karakter)</span><input className="input" type="password" autoComplete="new-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <label className="block"><span className="label">Ulangi password</span><input className="input" type="password" autoComplete="new-password" value={ulang} onChange={(e) => setUlang(e.target.value)} /></label>
        {ulang && password !== ulang && <span className="text-xs text-danger">Password belum sama.</span>}
      </div>
    </ConfirmDialog>
  )
}

function StatusDialog({ target, onTutup }: { target: AdminUser; onTutup: () => void }) {
  const nonaktifkan = target.is_active
  const simpan = useSimpanAkun(() => {
    toast.success(`Akun ${target.username} ${nonaktifkan ? 'dinonaktifkan' : 'diaktifkan kembali'}.`)
    onTutup()
  })
  return (
    <ConfirmDialog
      open
      title={nonaktifkan ? `Nonaktifkan ${target.username}?` : `Aktifkan kembali ${target.username}?`}
      description={nonaktifkan
        ? 'Akun tidak bisa login lagi. Riwayat transaksi & audit log yang dibuatnya tetap tersimpan, dan akun bisa diaktifkan kembali kapan saja.'
        : 'Akun bisa login lagi dengan peran dan password yang sama.'}
      confirmLabel={nonaktifkan ? 'Nonaktifkan' : 'Aktifkan'}
      confirmVariant={nonaktifkan ? 'danger' : 'primary'}
      loading={simpan.isPending}
      error={simpan.error ? errorMessage(simpan.error) : null}
      onCancel={onTutup}
      onConfirm={() => simpan.mutate({ target, body: { is_active: !nonaktifkan } })}
    />
  )
}

function ImportMakloon({ onSelesai }: { onSelesai: () => void }) {
  const qc = useQueryClient()
  const [file, setFile] = useState<File | null>(null)
  const [inputKey, setInputKey] = useState(0)
  const [hasil, setHasil] = useState<ImportResult | null>(null)
  const impor = useMutation({
    mutationFn: async () => {
      const body = new FormData()
      body.append('file', file!)
      return (await api.post<{ data: ImportResult }>('/api/admin/users/import-makloon', body)).data.data
    },
    onSuccess: (r) => {
      setHasil(r)
      setFile(null)
      setInputKey((k) => k + 1)
      toast.success(`Import selesai: ${r.created} baru, ${r.updated} diperbarui.`)
      void qc.invalidateQueries({ queryKey: ['makloon-options'] })
      onSelesai()
    },
    onError: (err) => toast.error(errorMessage(err)),
  })

  return (
    <details className="panel group">
      <summary className="flex cursor-pointer items-center justify-between px-6 py-4">
        <span>
          <span className="section-title">Import akun makloon</span>
          <span className="block text-xs text-muted">Buat banyak akun makloon sekaligus dari CSV/Excel.</span>
        </span>
        <span className="text-xs font-bold text-primary group-open:hidden">Buka</span>
      </summary>
      <div className="border-t border-border px-6 py-5">
        <p className="mb-3 text-xs text-slate-500">Kolom: nama_maklon, kecamatan, kabupaten. Kolom username & password boleh kosong (dibuat otomatis).</p>
        {hasil && (
          <div className="alert-warning mb-4">
            Import terakhir: {hasil.created} baru, {hasil.updated} diperbarui. Password bawaan akun baru: <strong>{hasil.default_password}</strong>.
            {hasil.errors.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5">{hasil.errors.slice(0, 5).map((e) => <li key={`${e.baris}-${e.pesan}`}>Baris {e.baris}: {e.pesan}</li>)}</ul>}
          </div>
        )}
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); impor.mutate() }}>
          <label className="block min-w-64 flex-1">
            <span className="label">File CSV/Excel</span>
            <input key={inputKey} required type="file" accept=".csv,.xlsx,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="input" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
          <button type="submit" disabled={impor.isPending || !file} className="btn btn-primary">{impor.isPending ? 'Mengimport...' : 'Import'}</button>
        </form>
      </div>
    </details>
  )
}

/** Admin mengisi jatah koreksi petugas (0-99). Tombol Simpan muncul bila nilai berubah. */
function JatahKoreksiCell({ target }: { target: AdminUser }) {
  const jatah = useJatahKoreksi(target.id)
  const atur = useAturJatah()
  const [isian, setIsian] = useState<string | null>(null)
  const nilai = isian ?? String(jatah.data ?? '')
  const angka = jatahValid(nilai)
  const ubah = (n: number) => setIsian(String(Math.min(JATAH_MAKS, Math.max(0, n))))
  const simpan = () => angka !== null && atur.mutate({ userId: target.id, jatah: angka }, {
    onSuccess: () => {
      toast.success(`Jatah koreksi ${target.username} menjadi ${angka}.`)
      setIsian(null)
    },
    onError: (err) => toast.error(errorMessage(err)),
  })

  return (
    <div className="flex items-center gap-1.5">
      <div className={`flex items-center overflow-hidden rounded-lg border bg-white ${angka === null && nilai !== '' ? 'border-danger' : 'border-border'}`}>
        <button type="button" className="px-2 py-1 text-sm font-bold text-primary-dark hover:bg-primary-tint disabled:opacity-40" disabled={!angka} onClick={() => ubah((angka ?? 0) - 1)} aria-label={`Kurangi jatah ${target.username}`}>−</button>
        <input
          className="w-10 border-x border-border py-1 text-center text-sm font-bold tabular-nums outline-none"
          inputMode="numeric"
          maxLength={2}
          value={nilai}
          onChange={(e) => setIsian(e.target.value.replace(/\D/g, ''))}
          onKeyDown={(e) => e.key === 'Enter' && simpan()}
          aria-label={`Jatah koreksi ${target.username} (0-${JATAH_MAKS})`}
        />
        <button type="button" className="px-2 py-1 text-sm font-bold text-primary-dark hover:bg-primary-tint disabled:opacity-40" disabled={angka === JATAH_MAKS} onClick={() => ubah((angka ?? 0) + 1)} aria-label={`Tambah jatah ${target.username}`}>+</button>
      </div>
      {isian !== null && angka !== jatah.data && (
        <button type="button" className="rounded-lg bg-primary px-2.5 py-1 text-xs font-bold text-white disabled:opacity-50" disabled={angka === null || atur.isPending} onClick={simpan}>Simpan</button>
      )}
    </div>
  )
}
