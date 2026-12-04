import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import AngkaInput from '../components/AngkaInput'
import ConfirmDialog from '../components/ConfirmDialog'
import { apiErrorMessage } from '../lib/apiError'
import { JAMINAN_DATA_CONTOH, useJaminanMakloon, useSimpanJaminanMakloon } from '../hooks/useJaminanMakloon'

const formatKg = (value: number) => `${new Intl.NumberFormat('id-ID').format(Math.round(value))} kg`
const formatRp = (value: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value)

type FormState = { makloon_user_id: number | null; bentuk_jaminan: string; jaminan_rp: string; kapasitas_total_kg: string }
const formAwal: FormState = { makloon_user_id: null, bentuk_jaminan: '', jaminan_rp: '', kapasitas_total_kg: '' }

/** Jaminan & kapasitas total per makloon (pola Konekto Bulog). Peran: Operasi. */
export default function JaminanMakloonPage() {
  const [q, setQ] = useState('')
  const [form, setForm] = useState<FormState>(formAwal)
  const [warning, setWarning] = useState<string | null>(null)
  const [konfirmasiTimpa, setKonfirmasiTimpa] = useState(false)
  const { data = [], isLoading } = useJaminanMakloon(q)
  const mutation = useSimpanJaminanMakloon()

  const terpilih = data.find((row) => row.makloon_user_id === form.makloon_user_id)
  const jaminanLama = terpilih?.jaminan ?? null

  const pilihMakloon = (id: number | null) => {
    const item = data.find((row) => row.makloon_user_id === id)
    setForm({
      makloon_user_id: id,
      bentuk_jaminan: item?.jaminan?.bentuk_jaminan ?? '',
      jaminan_rp: item?.jaminan ? String(Math.round(item.jaminan.jaminan_rp)) : '',
      kapasitas_total_kg: item?.jaminan ? String(Math.round(item.jaminan.kapasitas_total_kg)) : '',
    })
    setWarning(null)
  }

  // Satu makloon hanya punya SATU aturan: menyimpan ulang berarti menimpa, dan aturan lama tidak
  // disimpan di mana pun. Karena itu penimpaan minta konfirmasi yang menyebut angka lama & baru.
  const simpan = () => {
    if (!form.makloon_user_id || !form.jaminan_rp || !form.kapasitas_total_kg) {
      setWarning('Pilih makloon dan lengkapi jaminan serta kapasitas total sebelum menyimpan.')
      return
    }
    if (Number(form.kapasitas_total_kg) < 1) {
      setWarning('Kapasitas total minimal 1 kg.')
      return
    }
    if (jaminanLama) setKonfirmasiTimpa(true)
    else kirim()
  }

  const kirim = () => {
    if (!form.makloon_user_id) return
    setKonfirmasiTimpa(false)
    mutation.mutate({
      makloon_user_id: form.makloon_user_id,
      bentuk_jaminan: form.bentuk_jaminan.trim() || null,
      jaminan_rp: Number(form.jaminan_rp),
      kapasitas_total_kg: Number(form.kapasitas_total_kg),
    }, {
      onSuccess: (item) => {
        setWarning(null)
        setForm(formAwal)
        toast.success(`Jaminan ${item.nama_maklon} tersimpan.`)
      },
      onError: (err) => toast.error(apiErrorMessage(err, 'Gagal menyimpan jaminan makloon.')),
    })
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
      <div>
        <p className="text-[0.68rem] font-bold uppercase tracking-[0.18em] text-accent">Operasi</p>
        <h1 className="section-title mt-1">Jaminan & Kapasitas Makloon</h1>
        <p className="page-subtitle">Atur bentuk jaminan dan kapasitas total untuk makloon aktif. Kiriman makloon tertahan kalau gabah di tangannya melewati kapasitas.</p>
      </div>

      {JAMINAN_DATA_CONTOH && (
        <div className="alert-warning"><strong>Data contoh.</strong> Halaman ini belum tersambung ke server: angka di bawah fiktif dan perubahan hilang saat halaman dimuat ulang.</div>
      )}

      <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
        <form className="panel panel-pad h-fit space-y-4" onSubmit={(e) => { e.preventDefault(); simpan() }}>
          <h2 className="section-title">Input Jaminan</h2>
          {warning && <div className="alert-warning">{warning}</div>}
          <Field label="Makloon">
            <select className="input" value={form.makloon_user_id ?? ''} onChange={(e) => pilihMakloon(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Pilih makloon</option>
              {data.map((m) => <option key={m.makloon_user_id} value={m.makloon_user_id}>{m.nama_maklon}</option>)}
            </select>
          </Field>
          <Field label="Bentuk jaminan">
            <input className="input" maxLength={200} placeholder="mis. Bank Garansi, Deposito" value={form.bentuk_jaminan} onChange={(e) => setForm((prev) => ({ ...prev, bentuk_jaminan: e.target.value }))} />
          </Field>
          <Field label="Jaminan (Rp)">
            <AngkaInput required prefix="Rp " value={form.jaminan_rp} onChange={(value) => setForm((prev) => ({ ...prev, jaminan_rp: value }))} />
          </Field>
          <Field label="Kapasitas total (kg)">
            <AngkaInput required value={form.kapasitas_total_kg} onChange={(value) => setForm((prev) => ({ ...prev, kapasitas_total_kg: value }))} />
          </Field>

          {terpilih && (
            <div className="rounded-lg border border-border bg-primary-tint/40 p-3 text-xs text-slate-600">
              <div className="flex justify-between gap-4"><span>Kapasitas total</span><strong className="text-primary-dark">{formatKg(Number(form.kapasitas_total_kg || 0))}</strong></div>
              <div className="mt-2 flex justify-between gap-4">
                <span>Stok Pengurang Penerimaan Gudang</span>
                <strong className={terpilih.pantauan.melewati_batas ? 'text-danger' : 'text-primary-dark'}>{formatKg(terpilih.pantauan.gabah_ditangan)}</strong>
              </div>
              <p className="mt-2 text-[0.6875rem] leading-relaxed text-slate-500">Sisa dapat dikirim = kapasitas total − Stok Pengurang Penerimaan Gudang.</p>
            </div>
          )}

          <button type="submit" disabled={mutation.isPending} className="btn btn-primary w-full">{mutation.isPending ? 'Menyimpan...' : 'Simpan'}</button>
        </form>

        <section className="panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-white px-5 py-4">
            <h2 className="section-title">Pantauan Makloon</h2>
            <input className="input max-w-xs bg-white" placeholder="Cari makloon" aria-label="Cari makloon" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="text-left text-xs uppercase text-slate-500">
                <tr className="bg-primary-tint/60">
                  <th className="px-4 pb-1 pt-3" />
                  <th className="border-l border-border px-4 pb-1 pt-3 font-bold text-primary-dark" colSpan={3}>Aturan dari Operasi</th>
                  <th className="border-l border-border px-4 pb-1 pt-3 font-bold text-primary-dark" colSpan={2}>Posisi Makloon</th>
                </tr>
                <tr className="bg-primary-tint">
                  <th className="px-4 pb-3 pt-1">Makloon</th>
                  <th className="border-l border-border px-4 pb-3 pt-1">Bentuk Jaminan</th>
                  <th className="px-4 pb-3 pt-1 text-right">Nilai</th>
                  <th className="px-4 pb-3 pt-1 text-right">Kapasitas Total</th>
                  <th className="border-l border-border px-4 pb-3 pt-1 text-right">Stok Pengurang<br />Penerimaan Gudang</th>
                  <th className="px-4 pb-3 pt-1 text-right">Sisa Dapat Dikirim</th>
                </tr>
              </thead>
              <tbody>
                {isLoading && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">Memuat data...</td></tr>}
                {!isLoading && data.map((item) => {
                  const j = item.jaminan
                  const p = item.pantauan
                  return (
                    <tr key={item.makloon_user_id} className="border-t border-border odd:bg-white even:bg-surface hover:bg-primary-tint/60">
                      <td className="px-4 py-3">
                        <button type="button" className="text-left font-semibold text-primary-dark hover:text-primary" onClick={() => pilihMakloon(item.makloon_user_id)}>{item.nama_maklon}</button>
                        <div className="text-xs text-slate-500">{[item.kecamatan, item.kabupaten].filter(Boolean).join(', ') || item.username}</div>
                      </td>
                      <td className="border-l border-border px-4 py-3 text-slate-600">{j?.bentuk_jaminan || <span className="text-slate-400">belum dicatat</span>}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{j ? formatRp(j.jaminan_rp) : '-'}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{j ? formatKg(j.kapasitas_total_kg) : '-'}</td>
                      <td className={`border-l border-border px-4 py-3 text-right font-semibold tabular-nums ${p.melewati_batas ? 'text-danger' : 'text-primary-dark'}`}>
                        {formatKg(p.gabah_ditangan)}
                        {j && <div className="text-xs font-normal text-slate-500">dari {formatKg(j.kapasitas_total_kg)}</div>}
                        <div className="text-xs font-normal text-slate-400">Gabah Sudah IN {formatKg(p.gabah_masuk)} · Estimasi Gabah {formatKg(p.gabah_kembali)}</div>
                        {/* Nol punya dua sebab berbeda: belum ada gabah masuk, atau setoran olahan sudah melampauinya. */}
                        {p.gabah_kembali > p.gabah_masuk && (
                          <div className="text-xs font-normal text-success">kelebihan setoran {formatKg(p.gabah_kembali - p.gabah_masuk)} — plafon belum tersentuh</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {j ? (
                          <>
                            <strong className={p.sisa_dapat_diinput_kg <= 0 ? 'text-danger' : 'text-success'}>{formatKg(p.sisa_dapat_diinput_kg)}</strong>
                            <div className="text-xs text-slate-500">kapasitas − stok pengurang</div>
                          </>
                        ) : <span className="text-slate-400">jaminan belum diatur</span>}
                      </td>
                    </tr>
                  )
                })}
                {!isLoading && data.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">Tidak ada makloon yang cocok.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="border-t border-border bg-surface px-5 py-3 text-xs leading-relaxed text-slate-500">
            <strong>Stok Pengurang Penerimaan Gudang</strong> = Gabah Sudah IN − Estimasi Gabah.
            <strong> Sisa Dapat Dikirim</strong> = Kapasitas total − Stok Pengurang Penerimaan Gudang.
            Yang dihitung hanya gabah yang No IN-nya sudah terbit; angkanya berkurang setiap kali hasil olahan makloon ditimbang masuk gudang.
          </p>
        </section>
      </div>

      <ConfirmDialog
        open={konfirmasiTimpa}
        title="Ganti aturan jaminan yang berlaku?"
        confirmLabel="Ganti aturan"
        loading={mutation.isPending}
        onCancel={() => setKonfirmasiTimpa(false)}
        onConfirm={kirim}
        description={
          <>
            <p><strong>{terpilih?.nama_maklon ?? 'Makloon ini'}</strong> sudah punya aturan jaminan. Menyimpan akan menggantinya, dan aturan lama tidak disimpan di mana pun.</p>
            <p className="mt-2">Aturan baru berlaku untuk kiriman berikutnya. Kiriman yang sudah masuk tidak ditinjau ulang.</p>
            <dl className="mt-3 space-y-1 rounded-lg border border-border bg-surface px-3 py-2">
              <Perubahan label="Kapasitas total" lama={formatKg(jaminanLama?.kapasitas_total_kg ?? 0)} baru={formatKg(Number(form.kapasitas_total_kg || 0))} />
              <Perubahan label="Nilai jaminan" lama={formatRp(jaminanLama?.jaminan_rp ?? 0)} baru={formatRp(Number(form.jaminan_rp || 0))} />
              <Perubahan label="Bentuk jaminan" lama={jaminanLama?.bentuk_jaminan || 'belum dicatat'} baru={form.bentuk_jaminan.trim() || 'belum dicatat'} />
            </dl>
          </>
        }
      />
    </main>
  )
}

/** Satu baris "lama -> baru". Yang tidak berubah ditulis sekali supaya yang berubah menonjol. */
function Perubahan({ label, lama, baru }: { label: string; lama: string; baru: string }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right font-semibold">
        {lama === baru ? <span className="text-slate-500">{baru} (tetap)</span> : <><span className="text-slate-400 line-through">{lama}</span> <span className="text-primary-dark">{baru}</span></>}
      </dd>
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block"><span className="label">{label}</span>{children}</label>
}
