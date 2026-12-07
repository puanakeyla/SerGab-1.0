import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import ConfirmDialog from '../components/ConfirmDialog'
import FormHero from '../components/FormHero'
import api from '../lib/api'
import { apiErrorMessage } from '../lib/apiError'

export type Gudang = {
  id: number
  kode_gudang: string
  nama_gudang: string
  alamat: string | null
  kabupaten: string | null
  kapasitas_kg: string | null
  is_active: boolean
}

type FormGudang = { kode_gudang: string; nama_gudang: string; alamat: string; kabupaten: string; kapasitas_kg: string }
const KOSONG: FormGudang = { kode_gudang: '', nama_gudang: '', alamat: '', kabupaten: '', kapasitas_kg: '' }

// Master Gudang (admin). Gudang aktif menjadi pilihan pertama di halaman Pengolahan Gabah.
export default function AdminGudangPage() {
  const qc = useQueryClient()
  const [form, setForm] = useState<FormGudang>(KOSONG)
  const [editId, setEditId] = useState<number | null>(null)
  const [filter, setFilter] = useState<'' | '1' | '0'>('')
  const [hapusTarget, setHapusTarget] = useState<Gudang | null>(null)

  const daftar = useQuery({
    meta: { galatSendiri: true },
    queryKey: ['admin-gudang', filter],
    queryFn: async () => (await api.get<{ data: Gudang[] }>('/api/admin/gudang', { params: filter ? { aktif: filter } : {} })).data.data,
  })

  const segarkan = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['admin-gudang'] }),
    qc.invalidateQueries({ queryKey: ['gudang-options'] }),
  ])

  const simpan = useMutation({
    mutationFn: () => {
      const body = { ...form, alamat: form.alamat || null, kabupaten: form.kabupaten || null, kapasitas_kg: form.kapasitas_kg === '' ? null : Number(form.kapasitas_kg) }
      return editId ? api.patch(`/api/admin/gudang/${editId}`, body) : api.post('/api/admin/gudang', body)
    },
    onSuccess: async () => {
      toast.success(editId ? 'Gudang diperbarui.' : 'Gudang ditambahkan.')
      setForm(KOSONG)
      setEditId(null)
      await segarkan()
    },
    onError: (error) => toast.error(apiErrorMessage(error, 'Gagal menyimpan gudang.')),
  })

  const ubahStatus = useMutation({
    mutationFn: (g: Gudang) => api.patch(`/api/admin/gudang/${g.id}`, { is_active: !g.is_active }),
    onSuccess: segarkan,
    onError: (error) => toast.error(apiErrorMessage(error, 'Gagal mengubah status gudang.')),
  })

  // Backend menolak hapus gudang yang sudah dipakai Pengolahan Gabah (pesan tampil di dialog).
  const hapus = useMutation({
    mutationFn: (g: Gudang) => api.delete(`/api/admin/gudang/${g.id}`),
    onSuccess: async () => {
      toast.success('Gudang dihapus.')
      if (hapusTarget?.id === editId) { setEditId(null); setForm(KOSONG) }
      setHapusTarget(null)
      await segarkan()
    },
  })

  function mulaiEdit(g: Gudang) {
    setEditId(g.id)
    setForm({ kode_gudang: g.kode_gudang, nama_gudang: g.nama_gudang, alamat: g.alamat ?? '', kabupaten: g.kabupaten ?? '', kapasitas_kg: g.kapasitas_kg ?? '' })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const isi = (key: keyof FormGudang) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value })

  return (
    <div className="min-h-screen bg-surface">
      <FormHero title="Data Gudang" subtitle="Master gudang yang dipilih saat membuat Pengolahan Gabah." badge="Administrator" />

      <div className="relative mx-auto -mt-16 grid max-w-6xl gap-6 px-6 pb-16">
        <section className="panel panel-pad">
          <h2 className="section-title mb-4">{editId ? 'Ubah Gudang' : 'Tambah Gudang'}</h2>
          <form
            className="grid gap-4 md:grid-cols-2"
            onSubmit={(e: FormEvent) => {
              e.preventDefault()
              simpan.mutate()
            }}
          >
            <label className="block"><span className="label">Kode gudang</span><input className="input" required maxLength={20} value={form.kode_gudang} pattern="[A-Za-z0-9][A-Za-z0-9\-]*" title="Huruf, angka, dan tanda hubung (-)" onChange={(e) => setForm({ ...form, kode_gudang: e.target.value.toUpperCase().replace(/\s/g, '') })} placeholder="GDG-01" /></label>
            <label className="block"><span className="label">Nama gudang</span><input className="input" required maxLength={150} value={form.nama_gudang} onChange={isi('nama_gudang')} placeholder="Campang Raya 2" /></label>
            <label className="block"><span className="label">Alamat (opsional)</span><input className="input" maxLength={255} value={form.alamat} onChange={isi('alamat')} /></label>
            <label className="block"><span className="label">Kabupaten (opsional)</span><input className="input" maxLength={100} value={form.kabupaten} onChange={isi('kabupaten')} /></label>
            <label className="block"><span className="label">Kapasitas (kg, opsional)</span><input className="input" type="number" min={0} step="any" value={form.kapasitas_kg} onChange={isi('kapasitas_kg')} /></label>
            <div className="flex items-end gap-2">
              <button className="btn btn-primary" disabled={simpan.isPending}>{simpan.isPending ? 'Menyimpan...' : editId ? 'Simpan perubahan' : 'Tambah gudang'}</button>
              {editId && <button type="button" className="btn btn-ghost" onClick={() => { setEditId(null); setForm(KOSONG) }}>Batal</button>}
            </div>
          </form>
        </section>

        <section className="panel overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-5 py-3">
            <h2 className="section-title">Daftar Gudang</h2>
            <select className="input w-auto" value={filter} onChange={(e) => setFilter(e.target.value as '' | '1' | '0')} aria-label="Filter status gudang">
              <option value="">Semua status</option>
              <option value="1">Aktif</option>
              <option value="0">Nonaktif</option>
            </select>
          </div>
          {daftar.error && <div className="alert-danger rounded-none px-6 py-3">{apiErrorMessage(daftar.error, 'Gagal memuat gudang.')}</div>}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-primary-tint text-left text-primary-dark">
                <tr>
                  {['Kode', 'Nama', 'Kabupaten', 'Kapasitas', 'Status', 'Aksi'].map((h) => <th key={h} className="px-5 py-3 text-xs font-bold uppercase tracking-wide">{h}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-white">
                {daftar.isLoading && <tr><td className="px-5 py-4 text-gray-400" colSpan={6}>Memuat...</td></tr>}
                {daftar.data?.length === 0 && <tr><td className="px-5 py-4 text-gray-400" colSpan={6}>Belum ada gudang. Tambahkan lewat form di atas.</td></tr>}
                {daftar.data?.map((g) => (
                  <tr key={g.id}>
                    <td className="px-5 py-3 font-medium">{g.kode_gudang}</td>
                    <td className="px-5 py-3">{g.nama_gudang}{g.alamat && <div className="text-xs text-gray-500">{g.alamat}</div>}</td>
                    <td className="px-5 py-3">{g.kabupaten ?? '—'}</td>
                    <td className="px-5 py-3">{g.kapasitas_kg ? `${Number(g.kapasitas_kg).toLocaleString('id-ID')} kg` : '—'}</td>
                    <td className="px-5 py-3"><span className={g.is_active ? 'badge' : 'badge-danger'}>{g.is_active ? 'Aktif' : 'Nonaktif'}</span></td>
                    <td className="px-5 py-3">
                      <div className="flex gap-2">
                        <button className="btn btn-ghost" onClick={() => mulaiEdit(g)}>Ubah</button>
                        <button className="btn btn-ghost" disabled={ubahStatus.isPending} onClick={() => ubahStatus.mutate(g)}>{g.is_active ? 'Nonaktifkan' : 'Aktifkan'}</button>
                        <button className="btn btn-outline-danger" onClick={() => { hapus.reset(); setHapusTarget(g) }}>Hapus</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={hapusTarget !== null}
        title="Hapus gudang?"
        description={<>Gudang <b>{hapusTarget?.kode_gudang} · {hapusTarget?.nama_gudang}</b> akan dihapus permanen. Gudang yang sudah dipakai Pengolahan Gabah tidak bisa dihapus; nonaktifkan saja.</>}
        confirmLabel="Hapus"
        confirmVariant="danger"
        loading={hapus.isPending}
        error={hapus.error ? apiErrorMessage(hapus.error, 'Gagal menghapus gudang.') : null}
        onConfirm={() => hapusTarget && hapus.mutate(hapusTarget)}
        onCancel={() => setHapusTarget(null)}
      />
    </div>
  )
}
