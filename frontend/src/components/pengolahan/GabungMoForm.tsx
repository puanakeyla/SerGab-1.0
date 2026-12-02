import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import ConfirmDialog from '../ConfirmDialog'
import type { PengolahanGabah } from '../../hooks/usePengolahanGabah'
import api from '../../lib/api'
import { apiErrorMessage } from '../../lib/apiError'

const angka = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 })

/**
 * "Gabungkan LHPK jadi MO" di tahap Operasi (kontrak API 3.3 #10, #13, #17). Satu MO = satu
 * Makloon, jadi Makloon dikunci dari pengolahan yang sedang dibuka dan baris itu wajib ikut
 * (pola preselect GabungPoForm). Kandidat & validasi akhir tetap dari server.
 */
export default function GabungMoForm({ p, onChanged }: { p: PengolahanGabah; onChanged: () => void }) {
  const [selected, setSelected] = useState<Set<number>>(() => new Set([p.id]))
  const [cari, setCari] = useState('')
  const [form, setForm] = useState({ no_mo: '', no_tm_ada: '', no_tm_gudang: '' })
  const [konfirmasi, setKonfirmasi] = useState(false)

  const kandidat = useQuery({
    queryKey: ['mo-kandidat', p.makloon?.id],
    enabled: !!p.makloon,
    queryFn: async () => (await api.get<{ data: PengolahanGabah[] }>('/api/mo/kandidat', { params: { makloon_user_id: p.makloon?.id } })).data.data,
  })
  // Pengolahan yang sedang dibuka selalu tampil paling atas walau belum ada di daftar kandidat.
  const rows = useMemo(() => [p, ...(kandidat.data ?? []).filter((k) => k.id !== p.id)], [p, kandidat.data])
  const terlihat = rows.filter((r) => (r.lhpk?.no_lhpk ?? r.no_pengolahan).toLowerCase().includes(cari.trim().toLowerCase()))
  const dipilih = rows.filter((r) => selected.has(r.id))
  const totalOlah = dipilih.reduce((n, r) => n + Number(r.lhpk?.kuantum_olah_kg ?? 0), 0)
  const totalHgl = dipilih.reduce((n, r) => n + Number(r.hgl?.hgl_kg ?? 0), 0)

  const toggle = (id: number) => setSelected((lama) => {
    const baru = new Set(lama)
    if (id === p.id) return baru
    if (baru.has(id)) baru.delete(id)
    else baru.add(id)
    return baru
  })

  // Buat MO (draft) lalu langsung kirim ke Pengadaan: satu tombol seperti di desain.
  const buat = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<{ data: { id: number } }>('/api/mo', { ...form, makloon_user_id: p.makloon?.id, pengolahan_gabah_ids: [...selected] })
      await api.post(`/api/mo/${data.data.id}/kirim`)
    },
    onSuccess: () => {
      setKonfirmasi(false)
      toast.success(`MO ${form.no_mo} dibuat dari ${selected.size} LHPK dan dikirim ke Pengadaan.`)
      onChanged()
    },
  })
  const error = buat.error ? apiErrorMessage(buat.error, 'Gagal membuat MO.') : null
  const lengkap = form.no_mo.trim() && form.no_tm_ada.trim() && form.no_tm_gudang.trim()
  const isian = (key: keyof typeof form, label: string, placeholder?: string) => <label className="block"><span className="label">{label}</span><input required className="input" placeholder={placeholder} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></label>

  if (!p.makloon) return <p className="alert-danger">Makloon pengolahan ini belum diisi, jadi belum bisa digabung ke MO.</p>

  return (
    <section className="@container space-y-4">
      <div className="toolbar-card">
        <div>
          <h2 className="section-title">Gabungkan LHPK jadi MO</h2>
          <p className="page-subtitle">Pilih baris dari makloon yang sama, lalu isi nomor MO dan TM. Klik nomor LHPK untuk melihat detail.</p>
        </div>
        <span className="badge">Dipilih: {selected.size}</span>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <span className="badge">Makloon: {p.makloon.nama_maklon}</span>
        <input className="input max-w-xs" placeholder="Cari No. LHPK" value={cari} onChange={(e) => setCari(e.target.value)} aria-label="Cari No. LHPK" />
      </div>

      {kandidat.error && <p className="alert-danger">{apiErrorMessage(kandidat.error, 'Gagal memuat LHPK yang bisa digabung.')}</p>}
      <div className="data-table-wrap">
        <table className="data-table">
          <thead><tr><th className="w-10"></th><th>No. LHPK</th><th>Makloon</th><th className="text-right">Gabah Diolah</th><th className="text-right">Kuantum HGL</th></tr></thead>
          <tbody>
            {terlihat.map((r) => <tr key={r.id} className={selected.has(r.id) ? 'bg-primary-tint/40' : undefined}>
              <td><input type="checkbox" checked={selected.has(r.id)} disabled={r.id === p.id} onChange={() => toggle(r.id)} aria-label={`Pilih ${r.lhpk?.no_lhpk ?? r.no_pengolahan}`} /></td>
              <td><Link to={`/pengolahan-gabah/${r.id}`} target="_blank" className="font-semibold text-primary-dark underline decoration-dotted underline-offset-4">{r.lhpk?.no_lhpk ?? r.no_pengolahan}</Link></td>
              <td>{r.makloon?.nama_maklon ?? '—'}</td>
              <td className="text-right">{angka(Number(r.lhpk?.kuantum_olah_kg ?? 0))}</td>
              <td className="text-right">{angka(Number(r.hgl?.hgl_kg ?? 0))}</td>
            </tr>)}
            {kandidat.isLoading && <tr><td colSpan={5} className="py-4 text-center text-muted">Memuat LHPK lain...</td></tr>}
            {!kandidat.isLoading && terlihat.length === 0 && <tr><td colSpan={5} className="py-4 text-center text-muted">Tidak ada LHPK yang cocok.</td></tr>}
          </tbody>
        </table>
      </div>

      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setKonfirmasi(true) }}>
        <div className="grid gap-4 @md:grid-cols-3">
          {isian('no_mo', 'Nomor MO', 'MO/00832/02/2026/ADA08001')}
          {isian('no_tm_ada', 'Nomor TM ADA')}
          {isian('no_tm_gudang', 'Nomor TM Gudang')}
        </div>
        <div className="flex flex-wrap items-end gap-4">
          {([['Total gabah diolah', totalOlah], ['Total kuantum HGL', totalHgl]] as const).map(([label, nilai]) => <div key={label} className="min-w-56 flex-1 rounded-xl border border-border bg-surface px-5 py-4">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">{label}</div>
            <div className="mt-1 text-2xl font-bold text-primary-dark">{angka(nilai)}</div>
          </div>)}
          <button className="btn btn-primary" disabled={!lengkap || buat.isPending}>{buat.isPending ? 'Mengirim...' : 'Buat & Kirim ke Pengadaan'}</button>
        </div>
      </form>

      <ConfirmDialog
        open={konfirmasi}
        title="Buat MO dan kirim ke Pengadaan?"
        description={<>MO <strong>{form.no_mo}</strong> dibuat dari <strong>{selected.size} LHPK</strong> ({angka(totalOlah)} kg gabah diolah, {angka(totalHgl)} kg HGL), lalu langsung dikirim ke Pengadaan.</>}
        confirmLabel="Buat & kirim"
        loading={buat.isPending}
        error={error}
        onCancel={() => { setKonfirmasi(false); buat.reset() }}
        onConfirm={() => buat.mutate()}
      />
    </section>
  )
}
