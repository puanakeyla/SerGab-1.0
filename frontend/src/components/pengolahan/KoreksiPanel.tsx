import { useState } from 'react'
import { toast } from 'sonner'
import ConfirmDialog from '../ConfirmDialog'
import { HglFields, LhpkFields } from '../PengolahanFields'
import { useJatahKoreksi, useKoreksiPengolahan } from '../../hooks/useKoreksi'
import type { PengolahanGabah } from '../../hooks/usePengolahanGabah'
import { apiErrorMessage } from '../../lib/apiError'
import { KOREKSI_DATA_CONTOH } from '../../lib/koreksi'
import { bodyHgl, bodyLhpk, hglDari, lhpkDari, type FormFields } from '../../lib/pengolahan'

/** Koreksi data milik petugas pada pengolahan yang sudah selesai & terkunci. Satu simpan = satu jatah. */
export default function KoreksiPanel({ p, jenis, userId }: { p: PengolahanGabah; jenis: 'hgl' | 'lhpk'; userId: number }) {
  const jatah = useJatahKoreksi(userId)
  const koreksi = useKoreksiPengolahan()
  const awal = () => (jenis === 'hgl' ? hglDari(p) : lhpkDari(p))
  const [form, setForm] = useState<FormFields | null>(null)
  const [alasan, setAlasan] = useState('')
  const [konfirmasi, setKonfirmasi] = useState(false)

  const sisa = jatah.data ?? 0
  const habis = !jatah.isLoading && sisa <= 0
  const label = jenis === 'hgl' ? 'HGL' : 'LHPK'
  const berubah = form ? Object.entries(form).filter(([k, v]) => (awal()[k] ?? '') !== v).map(([k]) => k) : []

  const tutup = () => {
    setForm(null)
    setAlasan('')
    setKonfirmasi(false)
    koreksi.reset()
  }

  return (
    <div className="border-t border-border bg-warning-bg/50 px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-primary-dark">Koreksi data {label}</p>
          <p className="text-xs text-slate-500">Data sudah terkunci. Tiap koreksi tersimpan memakai satu jatah dan tercatat di audit log.</p>
        </div>
        <div className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 ${habis ? 'border-danger/30 bg-danger-bg text-danger' : 'border-primary/20 bg-white text-primary-dark'}`}>
          <span className="text-[0.65rem] font-bold uppercase tracking-wide">Sisa jatah</span>
          <span className="text-lg font-black tabular-nums">{jatah.isLoading ? '…' : sisa}</span>
        </div>
      </div>

      {KOREKSI_DATA_CONTOH && <p className="mt-3 rounded-md bg-warning-bg px-3 py-2 text-xs text-warning">Data contoh: jatah disimpan di browser dan koreksi belum dikirim ke server.</p>}
      {habis && <p className="mt-3 text-sm text-danger">Jatah koreksi Anda habis. Minta Admin menambah jatah di Kelola User.</p>}

      {!form && !habis && (
        <div className="mt-3 flex justify-end">
          <button type="button" className="btn btn-primary" onClick={() => setForm(awal())}>Koreksi data {label}</button>
        </div>
      )}

      {form && (
        <form
          className="mt-4 grid gap-3 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault()
            setKonfirmasi(true)
          }}
        >
          {jenis === 'hgl' ? <HglFields values={form} onChange={setForm} /> : <LhpkFields values={form} onChange={setForm} hglKg={p.hgl?.hgl_kg} />}
          <label className="block md:col-span-2">
            <span className="label">Alasan koreksi</span>
            <textarea className="input min-h-20" required minLength={5} maxLength={500} value={alasan} onChange={(e) => setAlasan(e.target.value)} placeholder="mis. salah ketik kuantum pada nota timbang" />
          </label>
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3 md:col-span-2">
            <span className="mr-auto text-xs text-muted">{berubah.length ? `${berubah.length} isian diubah` : 'Belum ada isian yang diubah'}</span>
            <button type="button" className="btn btn-ghost border border-border bg-white" onClick={tutup}>Batal</button>
            <button className="btn btn-primary" disabled={berubah.length === 0 || alasan.trim().length < 5}>Simpan koreksi</button>
          </div>
        </form>
      )}

      <ConfirmDialog
        open={konfirmasi}
        title={`Simpan koreksi ${label}?`}
        description={<>Jatah koreksi Anda berkurang <strong>{sisa} → {sisa - 1}</strong>. {sisa - 1 === 0 ? 'Setelah ini data terkunci lagi sampai Admin menambah jatah.' : ''}</>}
        confirmLabel="Simpan & pakai 1 jatah"
        loading={koreksi.isPending}
        error={koreksi.error ? apiErrorMessage(koreksi.error, 'Gagal menyimpan koreksi.') : null}
        onCancel={() => setKonfirmasi(false)}
        onConfirm={() => form && koreksi.mutate(
          { pengolahanId: p.id, userId, body: jenis === 'hgl' ? bodyHgl(form) : bodyLhpk(form), alasan: alasan.trim() },
          {
            onSuccess: (baru) => {
              toast.success(`Koreksi tersimpan. Sisa jatah ${baru}.`)
              tutup()
            },
          },
        )}
      />
    </div>
  )
}
