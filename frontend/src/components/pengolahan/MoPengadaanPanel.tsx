import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import ConfirmDialog from '../ConfirmDialog'
import { useAuth } from '../../hooks/useAuth'
import api from '../../lib/api'
import { apiErrorMessage } from '../../lib/apiError'

export type Mo = {
  id: number
  no_mo: string
  makloon: { id: number; nama_maklon: string } | null
  no_tm_ada: string | null
  no_tm_gudang: string | null
  current_stage: string
  status: string
  total_kuantum_olah_kg: number
  total_hgl_kg: number
  no_out: string | null
  tanggal_out: string | null
  anggota: { id: number; no_pengolahan: string; no_lhpk: string | null; gudang: string | null; kuantum_olah_kg: string | null; hgl_kg: string | null }[]
}

const angka = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 })
const hariIni = () => new Date().toISOString().slice(0, 10)

function labelMo(mo: Mo) {
  if (mo.status === 'selesai') return 'Selesai · OUT terbit'
  if (mo.status === 'ditolak') return 'Dikembalikan ke Operasi'
  if (mo.current_stage === 'pengadaan') return 'Diproses di Pengadaan'
  return 'Draft di Operasi'
}

/** Detail MO di tahap Pengadaan: anggota MO, lalu Pengadaan menerbitkan Nomor & Tanggal OUT (kontrak API 3.3 #12, #19). */
export default function MoPengadaanPanel({ moId, onChanged }: { moId: number; onChanged: () => void }) {
  const { user } = useAuth()
  const [form, setForm] = useState({ no_out: '', tanggal_out: hariIni() })
  const [konfirmasi, setKonfirmasi] = useState(false)
  const mo = useQuery({ queryKey: ['mo', moId], queryFn: async () => (await api.get<{ data: Mo }>(`/api/mo/${moId}`)).data.data })

  const terbitkan = useMutation({
    mutationFn: () => api.post(`/api/mo/${moId}/terima`, form),
    onSuccess: async () => {
      setKonfirmasi(false)
      toast.success(`Nomor OUT ${form.no_out} diterbitkan untuk MO ${mo.data?.no_mo}.`)
      await mo.refetch()
      onChanged()
    },
  })

  if (mo.isLoading) return <p className="text-sm text-slate-500">Memuat MO...</p>
  if (mo.error || !mo.data) return <p className="alert-danger">{apiErrorMessage(mo.error, 'Gagal memuat MO.')}</p>

  const m = mo.data
  const bisaTerbitkan = user?.role.nama_role === 'pengadaan' && m.current_stage === 'pengadaan' && m.status === 'menunggu_review'
  const lengkap = form.no_out.trim() && form.tanggal_out

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-white px-5 py-4">
        <div>
          <h3 className="section-title text-base">Pengadaan MO</h3>
          <p className="mt-2 text-sm text-slate-500">
            {m.no_out ? <>Nomor OUT <strong className="text-primary-dark">{m.no_out}</strong>, tanggal {m.tanggal_out}.</> : 'Nomor OUT bisa diisi setelah MO disetujui Pengadaan.'}
          </p>
          <p className="mt-1 text-xs text-slate-500">MO <strong>{m.no_mo}</strong> · Makloon {m.makloon?.nama_maklon ?? '—'} · TM ADA {m.no_tm_ada ?? '—'} · TM Gudang {m.no_tm_gudang ?? '—'}</p>
        </div>
        <span className={m.status === 'ditolak' ? 'badge-danger' : m.status === 'selesai' ? 'badge-success' : 'badge'}>{labelMo(m)}</span>
      </div>

      <p className="text-xs font-bold uppercase tracking-[0.08em] text-slate-500">Baris yang digabungkan ({m.anggota.length}) — klik untuk lihat detail</p>
      <div className="data-table-wrap">
        <table className="data-table">
          <thead><tr><th>No. LHPK</th><th>Gudang</th><th className="text-right">Gabah Diolah</th><th className="text-right">Kuantum HGL</th></tr></thead>
          <tbody>
            {m.anggota.map((a) => <tr key={a.id}>
              <td><Link to={`/pengolahan-gabah/${a.id}`} className="font-semibold text-primary-dark underline decoration-dotted underline-offset-4">{a.no_lhpk ?? a.no_pengolahan}</Link></td>
              <td>{a.gudang ?? '—'}</td>
              <td className="text-right">{angka(Number(a.kuantum_olah_kg ?? 0))}</td>
              <td className="text-right">{angka(Number(a.hgl_kg ?? 0))}</td>
            </tr>)}
          </tbody>
          <tfoot><tr className="font-semibold"><td colSpan={2}>Total</td><td className="text-right">{angka(m.total_kuantum_olah_kg)}</td><td className="text-right">{angka(m.total_hgl_kg)}</td></tr></tfoot>
        </table>
      </div>

      {bisaTerbitkan && (
        <form className="grid items-end gap-4 md:grid-cols-[1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); setKonfirmasi(true) }}>
          <label className="block"><span className="label">Nomor OUT</span><input required className="input" maxLength={50} placeholder="OUT/00832/02/2026/ADA08001" value={form.no_out} onChange={(e) => setForm({ ...form, no_out: e.target.value })} /></label>
          <label className="block"><span className="label">Tanggal OUT</span><input required type="date" className="input" max={hariIni()} value={form.tanggal_out} onChange={(e) => setForm({ ...form, tanggal_out: e.target.value })} /></label>
          <button className="btn btn-primary" disabled={!lengkap || terbitkan.isPending}>{terbitkan.isPending ? 'Menerbitkan...' : 'Terbitkan OUT'}</button>
        </form>
      )}

      <ConfirmDialog
        open={konfirmasi}
        title="Terbitkan Nomor OUT?"
        description={<>MO <strong>{m.no_mo}</strong> ({m.anggota.length} LHPK) disetujui dengan Nomor OUT <strong>{form.no_out}</strong> tanggal {form.tanggal_out}. Seluruh data pengolahan di MO ini dikunci.</>}
        confirmLabel="Terbitkan OUT"
        loading={terbitkan.isPending}
        error={terbitkan.error ? apiErrorMessage(terbitkan.error, 'Gagal menerbitkan OUT.') : null}
        onCancel={() => { setKonfirmasi(false); terbitkan.reset() }}
        onConfirm={() => terbitkan.mutate()}
      />
    </section>
  )
}
