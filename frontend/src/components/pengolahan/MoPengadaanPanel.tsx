import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import ConfirmDialog from '../ConfirmDialog'
import { useAuth } from '../../hooks/useAuth'
import api from '../../lib/api'
import { apiErrorMessage } from '../../lib/apiError'
import { labelMo, type Mo } from '../../lib/pengolahan'

const angka = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 })
const hariIni = () => new Date().toISOString().slice(0, 10)

/**
 * Detail MO: anggota MO, lalu Pengadaan menerbitkan Nomor & Tanggal OUT atau mengembalikan MO ke
 * Operasi (kontrak API 3.3 #12, #19). MO yang dikembalikan dikirim ulang atau dibatalkan Operasi.
 */
export default function MoPengadaanPanel({ moId, onChanged }: { moId: number; onChanged: () => void }) {
  const { user } = useAuth()
  const role = user?.role.nama_role
  const [form, setForm] = useState({ no_out: '', tanggal_out: hariIni() })
  const [tm, setTm] = useState<{ no_tm_ada: string; no_tm_gudang: string } | null>(null)
  const [dialog, setDialog] = useState<null | 'terbitkan' | 'tolak' | 'batalkan'>(null)
  const [alasan, setAlasan] = useState('')
  const mo = useQuery({ queryKey: ['mo', moId], queryFn: async () => (await api.get<{ data: Mo }>(`/api/mo/${moId}`)).data.data })

  const selesai = async (pesan: string) => {
    setDialog(null)
    setAlasan('')
    setTm(null)
    toast.success(pesan)
    await mo.refetch()
    onChanged()
  }
  const terbitkan = useMutation({
    mutationFn: () => api.post(`/api/mo/${moId}/terima`, form),
    onSuccess: () => selesai(`Nomor OUT ${form.no_out} diterbitkan untuk MO ${mo.data?.no_mo}.`),
  })
  const tolak = useMutation({
    mutationFn: () => api.post(`/api/mo/${moId}/tolak`, { alasan: alasan.trim() }),
    onSuccess: () => selesai(`MO ${mo.data?.no_mo} dikembalikan ke Operasi.`),
  })
  const kirimUlang = useMutation({
    mutationFn: () => api.post(`/api/mo/${moId}/kirim`, tm ?? {}),
    onSuccess: () => selesai(`MO ${mo.data?.no_mo} dikirim ulang ke Pengadaan.`),
  })
  const batalkan = useMutation({
    mutationFn: () => api.post(`/api/mo/${moId}/batal`),
    onSuccess: () => selesai(`MO ${mo.data?.no_mo} dibatalkan; pengolahannya bisa digabung ulang.`),
  })

  if (mo.isLoading) return <p className="text-sm text-slate-500">Memuat MO...</p>
  if (mo.error || !mo.data) return <p className="alert-danger">{apiErrorMessage(mo.error, 'Gagal memuat MO.')}</p>

  const m = mo.data
  const bisaTerbitkan = role === 'pengadaan' && m.current_stage === 'pengadaan' && m.status === 'menunggu_review'
  const bisaKelola = role === 'operasi' && (m.status === 'draft' || m.status === 'ditolak')
  const nilaiTm = tm ?? { no_tm_ada: m.no_tm_ada ?? '', no_tm_gudang: m.no_tm_gudang ?? '' }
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

      {m.status === 'ditolak' && m.penolakan_terakhir && (
        <p className="alert-danger">Dikembalikan Pengadaan: {m.penolakan_terakhir.catatan}</p>
      )}
      {m.status === 'dibatalkan' && <p className="text-sm text-slate-500">MO ini dibatalkan Operasi. Pengolahannya sudah dilepas dan bisa digabung ke MO lain.</p>}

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
        <form className="grid items-end gap-4 md:grid-cols-[1fr_1fr_auto_auto]" onSubmit={(e) => { e.preventDefault(); setDialog('terbitkan') }}>
          <label className="block"><span className="label">Nomor OUT</span><input required className="input" maxLength={50} placeholder="OUT/00832/02/2026/ADA08001" value={form.no_out} onChange={(e) => setForm({ ...form, no_out: e.target.value })} /></label>
          <label className="block"><span className="label">Tanggal OUT</span><input required type="date" className="input" max={hariIni()} value={form.tanggal_out} onChange={(e) => setForm({ ...form, tanggal_out: e.target.value })} /></label>
          <button type="button" className="btn btn-outline-danger" onClick={() => setDialog('tolak')}>Tolak MO</button>
          <button className="btn btn-primary" disabled={!lengkap || terbitkan.isPending}>{terbitkan.isPending ? 'Menerbitkan...' : 'Terbitkan OUT'}</button>
        </form>
      )}

      {bisaKelola && (
        <form className="grid items-end gap-4 md:grid-cols-[1fr_1fr_auto_auto]" onSubmit={(e) => { e.preventDefault(); kirimUlang.mutate() }}>
          <label className="block"><span className="label">Nomor TM ADA</span><input required className="input" maxLength={50} value={nilaiTm.no_tm_ada} onChange={(e) => setTm({ ...nilaiTm, no_tm_ada: e.target.value })} /></label>
          <label className="block"><span className="label">Nomor TM Gudang</span><input required className="input" maxLength={50} value={nilaiTm.no_tm_gudang} onChange={(e) => setTm({ ...nilaiTm, no_tm_gudang: e.target.value })} /></label>
          <button type="button" className="btn btn-outline-danger" onClick={() => setDialog('batalkan')}>Batalkan MO</button>
          <button className="btn btn-primary" disabled={kirimUlang.isPending}>{kirimUlang.isPending ? 'Mengirim...' : 'Kirim ulang ke Pengadaan'}</button>
          {kirimUlang.error && <p className="alert-danger md:col-span-4">{apiErrorMessage(kirimUlang.error, 'Gagal mengirim ulang MO.')}</p>}
        </form>
      )}

      <ConfirmDialog
        open={dialog === 'terbitkan'}
        title="Terbitkan Nomor OUT?"
        description={<>MO <strong>{m.no_mo}</strong> ({m.anggota.length} LHPK) disetujui dengan Nomor OUT <strong>{form.no_out}</strong> tanggal {form.tanggal_out}. Seluruh data pengolahan di MO ini dikunci.</>}
        confirmLabel="Terbitkan OUT"
        loading={terbitkan.isPending}
        error={terbitkan.error ? apiErrorMessage(terbitkan.error, 'Gagal menerbitkan OUT.') : null}
        onCancel={() => { setDialog(null); terbitkan.reset() }}
        onConfirm={() => terbitkan.mutate()}
      />

      <ConfirmDialog
        open={dialog === 'tolak'}
        title="Kembalikan MO ke Operasi?"
        description={<>MO <strong>{m.no_mo}</strong> dan {m.anggota.length} pengolahannya kembali ke Operasi untuk diperbaiki.</>}
        confirmLabel="Kirim penolakan"
        confirmVariant="danger"
        loading={tolak.isPending}
        confirmDisabled={alasan.trim().length < 5}
        error={tolak.error ? apiErrorMessage(tolak.error, 'Gagal menolak MO.') : null}
        onCancel={() => { setDialog(null); setAlasan(''); tolak.reset() }}
        onConfirm={() => tolak.mutate()}
      >
        <textarea className="input mt-3 min-h-24" maxLength={500} placeholder="Alasan penolakan (minimal 5 karakter)" value={alasan} onChange={(e) => setAlasan(e.target.value)} />
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog === 'batalkan'}
        title="Batalkan MO?"
        description={<>MO <strong>{m.no_mo}</strong> dibatalkan dan nomornya tidak bisa dipakai lagi. {m.anggota.length} pengolahan dilepas: bisa digabung ke MO baru, atau ditolak satu per satu ke tahap sebelumnya.</>}
        confirmLabel="Batalkan MO"
        confirmVariant="danger"
        loading={batalkan.isPending}
        error={batalkan.error ? apiErrorMessage(batalkan.error, 'Gagal membatalkan MO.') : null}
        onCancel={() => { setDialog(null); batalkan.reset() }}
        onConfirm={() => batalkan.mutate()}
      />
    </section>
  )
}
