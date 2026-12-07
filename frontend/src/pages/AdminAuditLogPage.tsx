import { Fragment, useDeferredValue, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import api from '../lib/api'
import { useAuth } from '../hooks/useAuth'
import { SkeletonTable } from '../components/Skeleton'
import FormHero from '../components/FormHero'

type AuditLog = {
  id: number
  transaksi_id: string | null
  pengolahan_gabah_id: number | null
  no_pengolahan?: string | null
  mo_id: number | null
  no_mo?: string | null
  user_id: number | null
  username: string | null
  role: string | null
  aksi: string
  detail: Record<string, unknown> | null
  created_at: string
}

type Paginated<T> = {
  data: T[]
  meta: {
    current_page: number
    last_page: number
    from: number | null
    to: number | null
    total: number
  }
}

// ---- Peta label ramah-awam ------------------------------------------------

const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrator',
  jemput_pangan: 'Jemput Pangan',
  makloon: 'Makloon',
  ub_jastasma: 'UB Jastasma',
  pengadaan: 'Pengadaan',
  keuangan: 'Keuangan',
  gudang: 'Gudang',
  operasi: 'Operasi',
}

const STAGE_LABELS: Record<string, string> = {
  jemput_pangan: 'Jemput Pangan',
  makloon: 'Makloon',
  ub_jastasma: 'UB Jastasma',
  pengadaan: 'Pengadaan',
  keuangan: 'Keuangan',
  gudang: 'Gudang',
  operasi: 'Operasi',
}

// Label grup (level-1 pada snapshot rekap) untuk memperjelas asal field pada diff.
const GROUP_LABELS: Record<string, string> = {
  data_jemput_pangan: 'Jemput Pangan',
  data_makloon_tjp: 'Makloon',
  data_makloon_mpp: 'Makloon',
  data_ub_jastasma: 'UB Jastasma',
  data_pengadaan: 'Pengadaan',
  before: '',
  after: '',
}

const FIELD_LABELS: Record<string, string> = {
  id_pemasok: 'ID Pemasok',
  supir: 'Supir',
  plat_mobil: 'Plat Mobil',
  nama_poktan_gapoktan: 'Poktan/Gapoktan',
  desa: 'Desa',
  kecamatan: 'Kecamatan',
  kabupaten: 'Kabupaten',
  makloon_user_id: 'Makloon (ID)',
  tanggal_kirim: 'Tanggal Kirim',
  kuantum: 'Kuantum (kg)',
  jarak_ke_makloon_km: 'Jarak (km)',
  tanggal_bongkar: 'Tanggal Bongkar',
  kuantum_bongkar: 'Kuantum Bongkar (kg)',
  ka1: 'KA1',
  ka2: 'KA2',
  ka3: 'KA3',
  hampa: 'Hampa',
  butir_hijau: 'Butir Hijau',
  no_po: 'No. PO',
  no_in: 'No. IN',
  harga: 'Harga/kg',
  total_harga: 'Total Harga',
  no_spp: 'No. SPP',
  tanggal_bayar: 'Tanggal Bayar',
  status: 'Status',
  status_bayar: 'Status Bayar',
  current_stage: 'Tahap Saat Ini',
  status_keseluruhan: 'Status Keseluruhan',
  skema: 'Skema',
  id_transaksi: 'ID Transaksi',
  username: 'Username',
  role_id: 'Role (ID)',
  nama_maklon: 'Nama Makloon',
  is_active: 'Status Aktif',
  tanggal_terima: 'Tanggal Terima',
  hgl_kg: 'HGL (kg)',
  estimasi_gabah_kg: 'Estimasi Gabah (kg)',
  no_lhpk: 'No. LHPK',
  tanggal_lhpk: 'Tanggal LHPK',
  kuantum_olah_kg: 'Kuantum Olah (kg)',
  broken_kg: 'Broken (kg)',
  menir_kg: 'Menir (kg)',
  katul_kg: 'Katul (kg)',
  kode_gudang: 'Kode Gudang',
  nama_gudang: 'Nama Gudang',
}

// ---- Kategori aksi (warna tag) --------------------------------------------

type Kategori = 'isi' | 'terima' | 'tolak' | 'ubah' | 'buat' | 'hapus' | 'bayar' | 'gabung' | 'impor' | 'akun' | 'lain'

const KATEGORI_STYLE: Record<Kategori, { tag: string; kelas: string }> = {
  isi: { tag: 'Isi Data', kelas: 'bg-amber-50 text-amber-700 ring-amber-200' },
  terima: { tag: 'Terima', kelas: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  tolak: { tag: 'Tolak', kelas: 'bg-rose-50 text-rose-700 ring-rose-200' },
  ubah: { tag: 'Ubah', kelas: 'bg-sky-50 text-sky-700 ring-sky-200' },
  buat: { tag: 'Buat', kelas: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  hapus: { tag: 'Hapus', kelas: 'bg-rose-50 text-rose-700 ring-rose-200' },
  bayar: { tag: 'Bayar', kelas: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  gabung: { tag: 'Gabung PO', kelas: 'bg-indigo-50 text-indigo-700 ring-indigo-200' },
  impor: { tag: 'Impor', kelas: 'bg-violet-50 text-violet-700 ring-violet-200' },
  akun: { tag: 'Akun', kelas: 'bg-teal-50 text-teal-700 ring-teal-200' },
  lain: { tag: 'Aktivitas', kelas: 'bg-slate-100 text-slate-600 ring-slate-200' },
}

function d(detail: Record<string, unknown> | null, key: string): string {
  const value = detail?.[key]
  return value === null || value === undefined ? '' : String(value)
}

function stageLabel(value: string) {
  return STAGE_LABELS[value] ?? value.replaceAll('_', ' ')
}

function roleLabel(value: string | null) {
  if (!value) return '-'
  return ROLE_LABELS[value] ?? value.replaceAll('_', ' ')
}

type Modul = 'transaksi' | 'pengolahan' | 'admin' | 'akun'

type AksiConfig = {
  kategori: Kategori
  // Grup di filter; sama dengan nilai `modul` yang diterima backend.
  modul?: Modul
  // Label singkat untuk dropdown filter.
  label: string
  // Kalimat lengkap untuk feed.
  kalimat: (log: AuditLog) => string
}

const AKSI_CONFIG: Record<string, AksiConfig> = {
  submit_stage: {
    kategori: 'isi',
    modul: 'transaksi',
    label: 'Isi & kirim data tahap',
    kalimat: (log) => `Mengisi & mengirim data tahap ${stageLabel(d(log.detail, 'stage'))}`,
  },
  terima: {
    kategori: 'terima',
    modul: 'transaksi',
    label: 'Terima tahap',
    kalimat: (log) => `Menerima & mengunci data tahap ${stageLabel(d(log.detail, 'stage'))}`,
  },
  tolak: {
    kategori: 'tolak',
    modul: 'transaksi',
    label: 'Tolak tahap',
    kalimat: (log) => `Menolak data tahap ${stageLabel(d(log.detail, 'stage'))} dan mengembalikannya untuk revisi`,
  },
  terima_po: {
    kategori: 'terima',
    modul: 'transaksi',
    label: 'Setujui PO',
    kalimat: () => 'Menyetujui PO',
  },
  tolak_po: {
    kategori: 'tolak',
    modul: 'transaksi',
    label: 'Tolak PO',
    kalimat: () => 'Menolak PO dan mengembalikannya untuk revisi',
  },
  gabungkan_po: {
    kategori: 'gabung',
    modul: 'transaksi',
    label: 'Gabungkan PO',
    kalimat: (log) => `Menggabungkan transaksi menjadi PO ${d(log.detail, 'no_po') || '(baru)'}`,
  },
  update_po: {
    kategori: 'ubah',
    modul: 'transaksi',
    label: 'Ubah data PO',
    kalimat: (log) => `Mengubah data PO ${d(log.detail, 'no_po') || ''}`.trim(),
  },
  isi_nomor_in: {
    kategori: 'isi',
    modul: 'transaksi',
    label: 'Isi No. IN',
    kalimat: () => 'Mengisi No. IN pada PO',
  },
  update_pembayaran: {
    kategori: 'bayar',
    modul: 'transaksi',
    label: 'Catat pembayaran',
    kalimat: (log) => {
      const spp = d(log.detail, 'no_spp')
      return spp ? `Mencatat pembayaran PO (No. SPP ${spp})` : 'Mencatat pembayaran PO'
    },
  },
  admin_rekap_update: {
    kategori: 'ubah',
    modul: 'admin',
    label: 'Edit data transaksi (admin)',
    kalimat: () => 'Mengedit data transaksi terkunci lewat rekap admin',
  },
  rekap_update_akses: {
    kategori: 'ubah',
    modul: 'transaksi',
    label: 'Perbaikan data (akses sementara)',
    kalimat: (log) => `Memperbaiki data tahap ${d(log.detail, 'role') || 'sendiri'} lewat akses yang dibuka Admin`,
  },
  admin_akses_edit_buka: {
    kategori: 'ubah',
    modul: 'admin',
    label: 'Buka akses perbaikan',
    kalimat: (log) => `Membuka akses perbaikan data untuk user "${d(log.detail, 'username')}"`,
  },
  admin_akses_edit_kunci: {
    kategori: 'ubah',
    modul: 'admin',
    label: 'Kunci akses perbaikan',
    kalimat: (log) => `Mengunci kembali akses perbaikan data user "${d(log.detail, 'username')}"`,
  },
  admin_rekap_delete: {
    kategori: 'hapus',
    modul: 'admin',
    label: 'Hapus transaksi (admin)',
    kalimat: () => 'Menghapus transaksi beserta data tahapnya',
  },
  admin_makloon_import: {
    kategori: 'impor',
    modul: 'admin',
    label: 'Impor makloon',
    kalimat: (log) => `Mengimpor data makloon: ${d(log.detail, 'created') || 0} dibuat, ${d(log.detail, 'updated') || 0} diperbarui, ${d(log.detail, 'errors') || 0} gagal`,
  },
  admin_user_create: {
    kategori: 'buat',
    modul: 'admin',
    label: 'Buat user',
    kalimat: (log) => `Membuat user "${d(log.detail, 'username')}" (${roleLabel(d(log.detail, 'role') || null)})`,
  },
  admin_user_update: {
    kategori: 'ubah',
    modul: 'admin',
    label: 'Ubah user',
    kalimat: (log) => `Mengubah data user${d(log.detail, 'password_changed') === 'true' || log.detail?.password_changed === true ? ' (termasuk reset password)' : ''}`,
  },
  admin_user_reset_password: {
    kategori: 'ubah',
    modul: 'admin',
    label: 'Reset password',
    kalimat: (log) => `Mereset password user "${d(log.detail, 'username')}"`,
  },
  admin_user_deactivate: {
    kategori: 'hapus',
    modul: 'admin',
    label: 'Nonaktifkan user',
    kalimat: (log) => `Menonaktifkan user "${d(log.detail, 'username')}"`,
  },
  save_stage_draft: {
    kategori: 'isi',
    modul: 'transaksi',
    label: 'Simpan draft tahap',
    kalimat: (log) => `Menyimpan draft data tahap ${stageLabel(d(log.detail, 'stage'))}`,
  },
  buat_pengolahan_gabah: {
    kategori: 'buat',
    modul: 'pengolahan',
    label: 'Buat pengolahan',
    kalimat: (log) => `Membuat pengolahan gabah alur ${d(log.detail, 'alur')}`,
  },
  simpan_draft_pengolahan_gabah: {
    kategori: 'isi',
    modul: 'pengolahan',
    label: 'Simpan draft pengolahan',
    kalimat: (log) => `Menyimpan draft ${d(log.detail, 'jenis_data').toUpperCase() || 'data'} tahap ${stageLabel(d(log.detail, 'tahap'))}`,
  },
  kirim_pengolahan_gabah: {
    kategori: 'isi',
    modul: 'pengolahan',
    label: 'Kirim data pengolahan',
    kalimat: (log) => `Mengirim data ${d(log.detail, 'jenis_data').toUpperCase()} ke ${stageLabel(d(log.detail, 'current_stage'))}`,
  },
  terima_pengolahan_gabah: {
    kategori: 'terima',
    modul: 'pengolahan',
    label: 'Terima pengolahan',
    kalimat: (log) => `Menerima & mengunci data tahap ${stageLabel(d(log.detail, 'tahap_diperiksa'))}`,
  },
  tolak_pengolahan_gabah: {
    kategori: 'tolak',
    modul: 'pengolahan',
    label: 'Tolak pengolahan',
    kalimat: (log) => `Menolak pengolahan dan mengembalikannya ke ${stageLabel(d(log.detail, 'current_stage'))}`,
  },
  koreksi_pengolahan_gabah: {
    kategori: 'ubah',
    modul: 'pengolahan',
    label: 'Koreksi data terkunci',
    kalimat: (log) => `Mengoreksi data ${d(log.detail, 'jenis_data').toUpperCase()} yang sudah terkunci (memakai 1 jatah)`,
  },
  buat_mo: {
    kategori: 'gabung',
    modul: 'pengolahan',
    label: 'Buat MO',
    kalimat: (log) => `Menggabungkan pengolahan menjadi MO ${d(log.detail, 'no_mo')}`.trim(),
  },
  kirim_mo: {
    kategori: 'isi',
    modul: 'pengolahan',
    label: 'Kirim MO',
    kalimat: () => 'Mengirim MO ke Pengadaan',
  },
  terima_mo: {
    kategori: 'terima',
    modul: 'pengolahan',
    label: 'Setujui MO',
    kalimat: (log) => `Menyetujui MO dan menerbitkan Nomor OUT ${d(log.detail, 'no_out')}`.trim(),
  },
  admin_kuota_koreksi: {
    kategori: 'ubah',
    modul: 'admin',
    label: 'Atur jatah koreksi',
    kalimat: (log) => `Mengubah jatah koreksi "${d(log.detail, 'username')}" dari ${d(log.detail, 'before') || 0} menjadi ${d(log.detail, 'after') || 0}`,
  },
  admin_gudang_create: {
    kategori: 'buat',
    modul: 'admin',
    label: 'Tambah gudang',
    kalimat: (log) => `Menambahkan gudang ${d(log.detail, 'kode_gudang')}`.trim(),
  },
  admin_gudang_update: {
    kategori: 'ubah',
    modul: 'admin',
    label: 'Ubah gudang',
    kalimat: () => 'Mengubah data gudang',
  },
  admin_gudang_delete: {
    kategori: 'hapus',
    modul: 'admin',
    label: 'Hapus gudang',
    kalimat: (log) => `Menghapus gudang ${d(log.detail, 'kode_gudang')}`.trim(),
  },
  buat_transaksi: {
    kategori: 'buat',
    modul: 'transaksi',
    label: 'Buat transaksi',
    kalimat: (log) => `Membuat transaksi baru skema ${d(log.detail, 'skema')}`.trim(),
  },
  unggah_foto: {
    kategori: 'isi',
    modul: 'transaksi',
    label: 'Unggah foto transaksi',
    kalimat: (log) => `Mengunggah ${fotoLabel(log)}`,
  },
  unggah_foto_po: {
    kategori: 'isi',
    modul: 'transaksi',
    label: 'Unggah foto PO',
    kalimat: (log) => `Mengunggah ${fotoLabel(log)} pada PO`,
  },
  hapus_foto_po: {
    kategori: 'hapus',
    modul: 'transaksi',
    label: 'Hapus foto PO',
    kalimat: (log) => `Menghapus ${fotoLabel(log)} pada PO`,
  },
  admin_hapus_foto: {
    kategori: 'hapus',
    modul: 'admin',
    label: 'Hapus foto transaksi (admin)',
    kalimat: (log) => `Menghapus ${fotoLabel(log)} transaksi`,
  },
  unggah_foto_pengolahan: {
    kategori: 'isi',
    modul: 'pengolahan',
    label: 'Unggah foto pengolahan',
    kalimat: (log) => `Mengunggah ${fotoLabel(log)}`,
  },
  login: {
    kategori: 'akun',
    modul: 'akun',
    label: 'Login',
    kalimat: (log) => `Masuk ke aplikasi (${d(log.detail, 'perangkat') === 'web' ? 'web' : `mobile: ${d(log.detail, 'perangkat')}`})`,
  },
  login_gagal: {
    kategori: 'tolak',
    modul: 'akun',
    label: 'Login gagal',
    kalimat: (log) => `Percobaan login gagal dengan username "${d(log.detail, 'username')}"`,
  },
  logout: {
    kategori: 'akun',
    modul: 'akun',
    label: 'Logout',
    kalimat: () => 'Keluar dari aplikasi',
  },
}

function fotoLabel(log: AuditLog) {
  const jenis = d(log.detail, 'jenis_foto')
  return jenis ? jenis.replaceAll('_', ' ') : 'foto'
}

function configFor(aksi: string): AksiConfig {
  return AKSI_CONFIG[aksi] ?? {
    kategori: 'lain',
    label: aksi.replaceAll('_', ' '),
    kalimat: () => aksi.replaceAll('_', ' '),
  }
}

// ---- Diff Sebelum -> Sesudah ----------------------------------------------

type DiffRow = { label: string; sebelum: string; sesudah: string }

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Ratakan objek (maks 1 level nested) jadi peta "grup.field" -> nilai primitif.
function flatten(obj: unknown, prefix = ''): Record<string, unknown> {
  if (!isPlainObject(obj)) return {}
  const hasil: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (isPlainObject(value)) {
      Object.assign(hasil, flatten(value, path))
    } else {
      hasil[path] = value
    }
  }
  return hasil
}

function fieldLabelDariPath(path: string): string {
  const segmen = path.split('.')
  const field = segmen[segmen.length - 1]
  const grupKey = segmen.length > 1 ? segmen[segmen.length - 2] : ''
  const grup = GROUP_LABELS[grupKey]
  const labelField = FIELD_LABELS[field] ?? field.replaceAll('_', ' ')
  return grup ? `${grup} · ${labelField}` : labelField
}

function formatNilai(path: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Ya' : 'Tidak'
  const field = path.split('.').pop() ?? path
  if (/harga/.test(field) && Number.isFinite(Number(value))) {
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value))
  }
  if (/^tanggal/.test(field) && /^\d{4}-\d{2}-\d{2}/.test(String(value))) {
    return new Date(String(value)).toLocaleDateString('id-ID')
  }
  return String(value)
}

function hitungDiff(detail: Record<string, unknown> | null): DiffRow[] {
  const before = flatten(detail?.before)
  const after = flatten(detail?.after)
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])]
  const rows: DiffRow[] = []
  for (const key of keys) {
    const sebelum = before[key]
    const sesudah = after[key]
    if (String(sebelum ?? '') === String(sesudah ?? '')) continue
    rows.push({
      label: fieldLabelDariPath(key),
      sebelum: formatNilai(key, sebelum),
      sesudah: formatNilai(key, sesudah),
    })
  }
  return rows
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
}

// ---- Halaman ---------------------------------------------------------------

type Filter = { q: string; aksi: string; role: string; modul: '' | Modul; dari: string; sampai: string }
const FILTER_KOSONG: Filter = { q: '', aksi: '', role: '', modul: '', dari: '', sampai: '' }

const MODUL_LABEL: Record<Modul, string> = { transaksi: 'Transaksi TJP/MPP', pengolahan: 'Pengolahan & MO', admin: 'Administrasi', akun: 'Akun & Login' }

function hariIniMinus(hari: number) {
  const t = new Date()
  t.setDate(t.getDate() - hari)
  return t.toISOString().slice(0, 10)
}

const RENTANG_CEPAT = [
  { label: 'Hari ini', dari: () => hariIniMinus(0) },
  { label: '7 hari', dari: () => hariIniMinus(6) },
  { label: '30 hari', dari: () => hariIniMinus(29) },
]

export default function AdminAuditLogPage() {
  const { user } = useAuth()
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(20)
  const [filter, setFilterState] = useState<Filter>(FILTER_KOSONG)
  const q = useDeferredValue(filter.q.trim())
  const setFilter = (ubah: Partial<Filter>) => {
    setPage(1)
    setFilterState((f) => ({ ...f, ...ubah }))
  }

  const params = Object.fromEntries(
    Object.entries({ ...filter, q, page, per_page: perPage }).filter(([, v]) => v !== ''),
  )
  const tanggalTerbalik = !!filter.dari && !!filter.sampai && filter.dari > filter.sampai

  const { data, isLoading, isFetching, error } = useQuery({
    meta: { galatSendiri: true },
    queryKey: ['admin-audit-logs', params],
    enabled: !tanggalTerbalik,
    placeholderData: keepPreviousData,
    queryFn: async () => (await api.get<Paginated<AuditLog>>('/api/admin/audit-logs', { params })).data,
  })

  if (user?.role.nama_role !== 'admin') return <Navigate to="/" replace />

  const logs = data?.data ?? []
  const meta = data?.meta
  const currentPage = meta?.current_page ?? page
  const lastPage = meta?.last_page ?? 1
  const jumlahFilter = Object.entries(filter).filter(([, v]) => v !== '').length
  const opsiAksi = Object.entries(AKSI_CONFIG).filter(([, cfg]) => !filter.modul || cfg.modul === filter.modul)

  return (
    <div className="min-h-screen bg-surface">
      <FormHero title="Audit Log" subtitle="Catatan siapa melakukan apa dan kapan — di seluruh alur transaksi, pengolahan, dan administrasi." badge="Administrator" />

      <div className="relative mx-auto -mt-16 max-w-7xl space-y-5 px-6 pb-16">
        <section className="panel panel-pad space-y-4">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[2fr_1.4fr_1fr_1fr_1fr]">
            <label className="block">
              <span className="label">Cari</span>
              <input className="input" placeholder="ID transaksi, No. pengolahan/MO, atau username" value={filter.q} onChange={(e) => setFilter({ q: e.target.value })} />
            </label>
            <label className="block">
              <span className="label">Jenis aktivitas</span>
              <select className="input" value={filter.aksi} onChange={(e) => setFilter({ aksi: e.target.value })}>
                <option value="">Semua aktivitas</option>
                {(Object.keys(MODUL_LABEL) as Modul[]).map((m) => {
                  const isi = opsiAksi.filter(([, cfg]) => cfg.modul === m)
                  return isi.length > 0 && (
                    <optgroup key={m} label={MODUL_LABEL[m]}>
                      {isi.map(([key, cfg]) => <option key={key} value={key}>{cfg.label}</option>)}
                    </optgroup>
                  )
                })}
              </select>
            </label>
            <label className="block">
              <span className="label">Role pelaku</span>
              <select className="input" value={filter.role} onChange={(e) => setFilter({ role: e.target.value })}>
                <option value="">Semua role</option>
                {Object.entries(ROLE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="label">Dari tanggal</span>
              <input className="input" type="date" value={filter.dari} max={filter.sampai || undefined} onChange={(e) => setFilter({ dari: e.target.value })} />
            </label>
            <label className="block">
              <span className="label">Sampai tanggal</span>
              <input className="input" type="date" value={filter.sampai} min={filter.dari || undefined} onChange={(e) => setFilter({ sampai: e.target.value })} />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
            <span className="mr-1 text-xs font-bold uppercase tracking-wide text-muted">Modul</span>
            {(['', 'transaksi', 'pengolahan', 'admin', 'akun'] as const).map((m) => (
              <button
                key={m || 'semua'}
                type="button"
                aria-pressed={filter.modul === m}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${filter.modul === m ? 'border-primary bg-primary text-white' : 'border-border bg-white text-slate-600 hover:border-primary'}`}
                onClick={() => setFilter({ modul: m, aksi: m && filter.aksi && AKSI_CONFIG[filter.aksi]?.modul !== m ? '' : filter.aksi })}
              >
                {m ? MODUL_LABEL[m] : 'Semua'}
              </button>
            ))}
            <span className="mx-1 hidden h-5 w-px bg-border sm:block" />
            {RENTANG_CEPAT.map((r) => (
              <button key={r.label} type="button" className="rounded-full border border-border bg-white px-3 py-1 text-xs font-semibold text-slate-600 hover:border-primary" onClick={() => setFilter({ dari: r.dari(), sampai: hariIniMinus(0) })}>
                {r.label}
              </button>
            ))}
            {jumlahFilter > 0 && (
              <button type="button" className="ml-auto text-xs font-bold text-danger hover:underline" onClick={() => { setPage(1); setFilterState(FILTER_KOSONG) }}>
                Hapus {jumlahFilter} filter
              </button>
            )}
          </div>
          {tanggalTerbalik && <p className="text-sm text-danger">Tanggal "dari" tidak boleh setelah tanggal "sampai".</p>}
        </section>

        <section className="panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4">
            <div>
              <h2 className="section-title">Riwayat aktivitas</h2>
              <p className="text-xs text-muted">{meta ? `${new Intl.NumberFormat('id-ID').format(meta.total)} aktivitas tercatat${jumlahFilter ? ' sesuai filter' : ''}` : 'Memuat...'}</p>
            </div>
            {isFetching && !isLoading && <span className="text-xs text-muted">Memperbarui...</span>}
          </div>

          {error && <div className="alert-danger rounded-none px-6 py-3">Gagal memuat audit log.</div>}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-primary-tint text-left text-primary-dark">
                <tr>
                  <th className="w-40 px-5 py-3 text-xs font-bold uppercase tracking-wide">Waktu</th>
                  <th className="w-44 px-5 py-3 text-xs font-bold uppercase tracking-wide">Pengguna</th>
                  <th className="px-5 py-3 text-xs font-bold uppercase tracking-wide">Aktivitas</th>
                  <th className="w-48 px-5 py-3 text-xs font-bold uppercase tracking-wide">Objek</th>
                  <th className="w-32 px-5 py-3 text-xs font-bold uppercase tracking-wide">Detail</th>
                </tr>
              </thead>
              <tbody className={`divide-y divide-border bg-white ${isFetching && !isLoading ? 'opacity-60' : ''}`}>
                {isLoading && <tr><td colSpan={5} className="p-6"><SkeletonTable rows={6} /></td></tr>}
                {!isLoading && logs.length === 0 && (
                  <tr><td colSpan={5} className="px-5 py-10 text-center text-muted">{jumlahFilter ? 'Tidak ada aktivitas yang cocok dengan filter.' : 'Belum ada aktivitas tercatat.'}</td></tr>
                )}
                {logs.map((log) => <AuditRow key={log.id} log={log} />)}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-6 py-4 text-sm">
            <div className="flex items-center gap-3 text-muted">
              <span>{meta?.total ? `Menampilkan ${meta.from}–${meta.to} dari ${meta.total}` : 'Tidak ada data'}</span>
              <select className="input h-8 w-auto py-0 text-xs" value={perPage} onChange={(e) => { setPage(1); setPerPage(Number(e.target.value)) }} aria-label="Baris per halaman">
                {[20, 50, 100].map((n) => <option key={n} value={n}>{n} / halaman</option>)}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <button className="btn btn-ghost" disabled={currentPage <= 1} onClick={() => setPage(1)}>«</button>
              <button className="btn btn-ghost" disabled={currentPage <= 1} onClick={() => setPage((v) => Math.max(1, v - 1))}>Sebelumnya</button>
              <span className="badge">Halaman {currentPage}/{lastPage}</span>
              <button className="btn btn-ghost" disabled={currentPage >= lastPage} onClick={() => setPage((v) => v + 1)}>Berikutnya</button>
              <button className="btn btn-ghost" disabled={currentPage >= lastPage} onClick={() => setPage(lastPage)}>»</button>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}

function Objek({ log }: { log: AuditLog }) {
  if (log.transaksi_id) return <Link className="font-mono text-xs font-semibold text-primary hover:underline" to={`/transaksi/${encodeURIComponent(log.transaksi_id)}`}>{log.transaksi_id}</Link>
  if (log.pengolahan_gabah_id) return <Link className="text-xs font-semibold text-primary hover:underline" to={`/pengolahan-gabah/${log.pengolahan_gabah_id}`}>{log.no_pengolahan ?? `Pengolahan #${log.pengolahan_gabah_id}`}</Link>
  if (log.mo_id) return <span className="text-xs font-semibold text-slate-600">{log.no_mo ?? `MO #${log.mo_id}`}</span>
  const target = d(log.detail, 'username') || d(log.detail, 'kode_gudang')
  return <span className="text-xs text-muted">{target || '—'}</span>
}

function AuditRow({ log }: { log: AuditLog }) {
  const [open, setOpen] = useState(false)
  const cfg = configFor(log.aksi)
  const gaya = KATEGORI_STYLE[cfg.kategori]
  const diff = hitungDiff(log.detail)
  const catatan = d(log.detail, 'catatan') || d(log.detail, 'alasan')
  const adaDetail = diff.length > 0 || !!catatan

  return (
    <Fragment>
      <tr className={`align-top transition-colors hover:bg-surface ${open ? 'bg-surface' : ''}`}>
        <td className="whitespace-nowrap px-5 py-3 text-xs tabular-nums text-slate-600">{formatDateTime(log.created_at)}</td>
        <td className="px-5 py-3">
          <div className="font-semibold text-primary-dark">{log.username ?? (log.user_id ? `User #${log.user_id}` : 'Tidak dikenal')}</div>
          <div className="text-xs text-muted">{roleLabel(log.role)}</div>
        </td>
        <td className="px-5 py-3">
          <span className={`mb-1 inline-flex items-center rounded-md px-2 py-0.5 text-[0.65rem] font-bold uppercase tracking-wide ring-1 ring-inset ${gaya.kelas}`}>{gaya.tag}</span>
          <div className="text-sm text-slate-700">{cfg.kalimat(log)}</div>
        </td>
        <td className="px-5 py-3"><Objek log={log} /></td>
        <td className="px-5 py-3">
          {adaDetail
            ? <button type="button" aria-expanded={open} className="text-xs font-semibold text-primary hover:underline" onClick={() => setOpen((v) => !v)}>
                {open ? 'Tutup' : diff.length ? `${diff.length} perubahan` : 'Lihat catatan'}
              </button>
            : <span className="text-xs text-muted">—</span>}
        </td>
      </tr>
      {open && (
        <tr className="bg-surface">
          <td colSpan={5} className="px-5 pb-4 pt-0">
            {catatan && <p className="mb-2 rounded-md border-l-2 border-rose-300 bg-rose-50/60 px-3 py-1.5 text-xs text-rose-700">Catatan: {catatan}</p>}
            {diff.length > 0 && (
              <div className="overflow-hidden rounded-lg border border-border bg-white">
                <table className="w-full text-xs">
                  <thead className="bg-surface text-left text-gray-500">
                    <tr>
                      <th className="px-3 py-1.5 font-semibold">Field</th>
                      <th className="px-3 py-1.5 font-semibold">Sebelum</th>
                      <th className="px-3 py-1.5 font-semibold">Sesudah</th>
                    </tr>
                  </thead>
                  <tbody>
                    {diff.map((row, i) => (
                      <tr key={i} className="border-t border-border">
                        <td className="px-3 py-1.5 font-medium text-primary-dark">{row.label}</td>
                        <td className="px-3 py-1.5 text-gray-500 line-through decoration-rose-300">{row.sebelum}</td>
                        <td className="px-3 py-1.5 font-semibold text-emerald-700">{row.sesudah}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </td>
        </tr>
      )}
    </Fragment>
  )
}
