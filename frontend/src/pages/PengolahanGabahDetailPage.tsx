import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import ConfirmDialog from '../components/ConfirmDialog'
import FormHero from '../components/FormHero'
import GabungMoForm from '../components/pengolahan/GabungMoForm'
import KoreksiPanel from '../components/pengolahan/KoreksiPanel'
import MoPengadaanPanel from '../components/pengolahan/MoPengadaanPanel'
import { DokumenFoto, Field, HglFields, HglRingkas, LhpkFields, LhpkRingkas } from '../components/PengolahanFields'
import { useAuth } from '../hooks/useAuth'
import { usePengolahanDetail, type PengolahanGabah, type StatusTahap, type TahapPengolahan } from '../hooks/usePengolahanGabah'
import api from '../lib/api'
import { apiErrorMessage } from '../lib/apiError'
import { DATA_MILIK } from '../lib/koreksi'
import { bodyHgl, bodyLhpk, hglDari, lhpkDari, TAHAP_LABEL, unggahFotoPengolahan, type FormFields } from '../lib/pengolahan'

/** Keterangan tiap tahap; tahap 1 & 2 bergantung alur (siapa yang input duluan). */
function keterangan(tahap: TahapPengolahan, alur: 'GDG' | 'UBJ') {
  if (tahap === 'gudang') return alur === 'GDG' ? 'Input makloon, data masuk gudang, nota timbang.' : 'Mencocokkan data LHPK, lalu input data masuk gudang & nota timbang.'
  if (tahap === 'ub_jastasma') return alur === 'GDG' ? 'Mencocokkan data gudang, lalu input LHPK.' : 'Input makloon, gudang, dan LHPK.'
  if (tahap === 'operasi') return 'Memeriksa data HGL & LHPK, lalu menggabungkan LHPK ke MO untuk Pengadaan.'
  return 'Review MO dan penerbitan Nomor OUT.'
}

function labelStatus(status: StatusTahap, tahap: TahapPengolahan, p: PengolahanGabah) {
  if (status === 'diterima') return tahap === 'pengadaan' ? 'Selesai' : tahap === 'operasi' ? 'Diteruskan ke Pengadaan' : 'Diterima'
  if (status === 'menunggu_review') return 'Menunggu diperiksa'
  if (status === 'diproses') return p.status === 'draft' ? 'Draft · belum dikirim' : `Diproses di ${TAHAP_LABEL[tahap]}`
  if (status === 'ditolak') return `Dikembalikan ${p.penolakan_terakhir ? `oleh ${TAHAP_LABEL[p.penolakan_terakhir.tahap] ?? p.penolakan_terakhir.tahap}` : ''}`.trim()
  return 'Belum sampai'
}

/** Draft: isian kosong dikirim null (bukan 0) supaya tersimpan sebagai belum diisi. */
const kosongJadiNull = (values: FormFields) =>
  Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v === '' ? null : v]))

const tanggalJam = (v: string | null) => (v ? new Date(v).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '')

export default function PengolahanGabahDetailPage() {
  const { id } = useParams()
  const qc = useQueryClient()
  const detail = usePengolahanDetail(id)
  const { user } = useAuth()
  const role = user?.role.nama_role ?? ''
  const [terbuka, setTerbuka] = useState<Set<string>>(new Set())
  const [form, setForm] = useState<FormFields | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [dialog, setDialog] = useState<null | 'terima' | 'tolak'>(null)
  const [alasan, setAlasan] = useState('')
  const [tanggalOut, setTanggalOut] = useState(() => new Date().toISOString().slice(0, 10))

  // Makloon dipilih di form tahap pertama (pola TJP: Jemput Pangan memilih Makloon tujuan).
  const isiTahapPertama = !!detail.data && detail.data.tahapan[0]?.tahap === detail.data.current_stage && detail.data.aksi_tersedia.some((a) => a.startsWith('isi_'))
  const opsiMakloon = useQuery({
    queryKey: ['makloon-options'],
    enabled: isiTahapPertama,
    queryFn: async () => (await api.get<{ data: { id: number; nama_maklon: string }[] }>('/api/makloon-options')).data.data,
  })

  const segarkan = () => qc.invalidateQueries({ queryKey: ['pengolahan-gabah'] })

  const terima = useMutation({
    mutationFn: () => api.post(`/api/pengolahan-gabah/${id}/terima`, detail.data?.current_stage === 'pengadaan' ? { tanggal_out: tanggalOut } : {}),
    onSuccess: async () => {
      setDialog(null)
      toast.success('Data diterima dan dikunci.')
      await segarkan()
    },
  })
  const tolak = useMutation({
    mutationFn: () => api.post(`/api/pengolahan-gabah/${id}/tolak`, { alasan }),
    onSuccess: async () => {
      setDialog(null)
      setAlasan('')
      toast.success('Dikembalikan ke tahap sebelumnya untuk diperbaiki.')
      await segarkan()
    },
  })
  // Simpan draft & Kirim sama dengan TJP/MPP dan mobile: draft disimpan di server, jadi bisa
  // dilanjutkan dari perangkat mana pun. Draft dulu baru foto (foto butuh baris data tahap);
  // saat Kirim, foto wajib sudah ada di server, jadi urutannya draft → foto → kirim.
  const kirim = useMutation({
    mutationFn: async ({ jenis, values, aksi }: { jenis: 'hgl' | 'lhpk'; values: FormFields; aksi: 'draft' | 'kirim' }) => {
      const { makloon_user_id: _makloon, ...mentah } = values
      const isi = aksi === 'draft' ? kosongJadiNull(mentah) : jenis === 'hgl' ? bodyHgl(mentah) : bodyLhpk(mentah)
      const body = { ...isi, ...(isiTahapPertama && values.makloon_user_id ? { makloon_user_id: Number(values.makloon_user_id) } : {}) }
      const url = `/api/pengolahan-gabah/${id}/${jenis}`
      if (aksi === 'draft' || file) await api.patch(url, { ...body, aksi: 'draft' })
      if (file) await unggahFotoPengolahan(Number(id), jenis === 'hgl' ? 'foto_nota_timbang' : 'foto_lhpk', file)
      if (aksi === 'kirim') await api.patch(url, body)
    },
    onSuccess: async (_res, { aksi }) => {
      setForm(null)
      setFile(null)
      toast.success(aksi === 'draft' ? 'Draft tersimpan. Bisa dilanjutkan dari web maupun HP.' : 'Data dikirim ke tahap berikutnya.')
      await segarkan()
    },
    onError: (error) => toast.error(apiErrorMessage(error, 'Gagal mengirim data.')),
  })

  if (detail.isLoading) return <p className="p-8 text-sm text-slate-500">Memuat data...</p>
  if (detail.error || !detail.data) return <p className="alert-danger m-8">{apiErrorMessage(detail.error, 'Data pengolahan tidak ditemukan.')}</p>

  const p = detail.data
  const selesai = p.tahapan.filter((t) => t.status === 'diterima').length
  const aksi = p.aksi_tersedia
  const isiJenis = aksi.includes('isi_hgl') ? 'hgl' : aksi.includes('isi_lhpk') ? 'lhpk' : null
  const indexAktif = p.tahapan.findIndex((t) => t.tahap === p.current_stage)
  const tahapDiperiksa = indexAktif > 0 ? p.tahapan[indexAktif - 1].tahap : null
  const errorAksi = apiErrorMessage(terima.error ?? tolak.error, '')
  const nilaiForm: FormFields = form ?? { ...(isiJenis === 'hgl' ? hglDari(p) : lhpkDari(p)), makloon_user_id: p.makloon ? String(p.makloon.id) : '' }
  const toggle = (tahap: string) => setTerbuka((s) => {
    const baru = new Set(s)
    if (baru.has(tahap)) baru.delete(tahap)
    else baru.add(tahap)
    return baru
  })

  return (
    <div className="min-h-screen bg-surface">
      <FormHero title={p.no_pengolahan} subtitle={`Alur ${p.alur}: ${p.tahapan.map((t) => TAHAP_LABEL[t.tahap]).join(' → ')}`} badge={`Pengolahan ${p.alur}`} backTo="/pengolahan-gabah" backLabel="Daftar pengolahan" />

      <div className="relative mx-auto -mt-16 w-full max-w-[52rem] space-y-5 px-6 pb-16">
        <section className="panel flex flex-wrap items-start justify-between gap-4 p-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-accent">Pengolahan alur {p.alur}</p>
            <h1 className="mt-1 font-bold text-primary-dark">{p.no_pengolahan}</h1>
            <p className="mt-2 text-sm text-slate-500">Gudang: <strong className="text-primary-dark">{p.gudang?.nama_gudang ?? '—'}</strong> · Makloon: <strong className="text-primary-dark">{p.makloon?.nama_maklon ?? '—'}</strong></p>
            {p.no_out && <p className="mt-1 text-sm text-slate-500">Nomor OUT: <strong className="text-primary-dark">{p.no_out}</strong> · {p.tanggal_out}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="badge">{selesai}/{p.tahapan.length} tahap</span>
            <span className={p.status === 'ditolak' ? 'badge-danger' : 'badge'}>{p.status === 'selesai' ? 'Selesai · terkunci' : `Aktif: ${TAHAP_LABEL[p.current_stage] ?? p.current_stage}`}</span>
          </div>
        </section>

        {p.riwayat_penolakan.length > 0 && (
          <section className="panel p-5">
            <h2 className="section-title mb-2">Riwayat penolakan</h2>
            <ul className="space-y-2 text-sm">
              {p.riwayat_penolakan.map((r, i) => <li key={i} className="rounded-lg bg-danger-bg px-3 py-2 text-danger">
                <strong>{TAHAP_LABEL[r.tahap] ?? r.tahap}</strong> ({r.ditolak_oleh ?? '—'}, {tanggalJam(r.ditolak_pada)}): {r.catatan}
              </li>)}
            </ul>
          </section>
        )}

        <ol className="relative space-y-4 before:absolute before:left-4 before:top-6 before:h-[calc(100%-3rem)] before:w-px before:bg-border">
          {p.tahapan.map((t, i) => {
            const aktif = t.tahap === p.current_stage
            const sudah = t.status === 'diterima'
            const ringkas = t.tahap === 'gudang' ? <HglRingkas p={p} /> : t.tahap === 'ub_jastasma' ? <LhpkRingkas p={p} /> : t.tahap === 'pengadaan' && p.no_out
              ? <p className="text-sm text-slate-600">Nomor OUT <strong>{p.no_out}</strong>, tanggal OUT {p.tanggal_out}.</p>
              : <p className="text-sm text-slate-500">Tahap ini memeriksa data; tidak ada input data sendiri.</p>
            const punyaData = (t.tahap === 'gudang' && p.hgl) || (t.tahap === 'ub_jastasma' && p.lhpk) || (t.tahap === 'pengadaan' && p.no_out) || t.tahap === 'operasi'
            const bisaPeriksa = aktif && (aksi.includes('terima') || aksi.includes('tolak'))
            const isiDiSini = aktif && isiJenis !== null
            // Operasi meneruskan ke Pengadaan hanya lewat MO (kontrak API 3.3).
            const isiMo = aktif && t.tahap === 'operasi' && aksi.includes('masuk_mo')
            return (
              <li key={t.tahap} className="relative pl-14">
                <span className={`absolute left-0 top-5 grid h-8 w-8 place-items-center rounded-full border text-xs font-bold ${sudah ? 'border-success bg-success text-white' : aktif ? 'border-accent bg-white text-accent ring-4 ring-accent/15' : 'border-border bg-white text-slate-400'}`}>
                  {sudah ? '✓' : i + 1}
                </span>
                <section className={`overflow-hidden rounded-xl border bg-white ${aktif ? 'border-accent/50 shadow-md shadow-primary/5' : 'border-border'}`}>
                  <div className="flex items-start justify-between gap-3 p-5">
                    <div>
                      <h2 className="font-bold text-primary-dark">{TAHAP_LABEL[t.tahap]}</h2>
                      <p className="mt-1 text-sm text-slate-500">{keterangan(t.tahap, p.alur)}</p>
                      {t.terkunci_pada && <p className="mt-1 text-xs font-medium text-success">🔒 Dikunci {tanggalJam(t.terkunci_pada)}</p>}
                    </div>
                    <span className={`shrink-0 ${t.status === 'ditolak' ? 'badge-danger' : 'badge'}`}>{labelStatus(t.status, t.tahap, p)}</span>
                  </div>

                  {punyaData && t.status !== 'belum' && (
                    <div className="border-t border-border px-5 py-3">
                      <button type="button" className="text-sm font-semibold text-primary-dark hover:underline" onClick={() => toggle(t.tahap)}>{terbuka.has(t.tahap) ? 'Sembunyikan detail' : 'Lihat detail'}</button>
                      {terbuka.has(t.tahap) && <div className="mt-3">{ringkas}</div>}
                    </div>
                  )}

                  {bisaPeriksa && tahapDiperiksa && (
                    <div className="border-t border-border bg-primary-tint/40 px-5 py-4">
                      <p className="mb-3 text-sm text-slate-600">Giliran Anda memeriksa data <strong>{TAHAP_LABEL[tahapDiperiksa]}</strong>. {aksi.includes('terima') ? `Terima untuk mengunci datanya${t.tahap === 'pengadaan' ? ' dan menerbitkan Nomor OUT' : ''}, atau tolak` : 'Gabungkan ke MO di bawah, atau tolak'} untuk mengembalikannya.</p>
                      <div className="flex flex-wrap justify-end gap-3">
                        {aksi.includes('tolak') && <button type="button" className="btn btn-outline-danger" onClick={() => setDialog('tolak')}>Tolak</button>}
                        {aksi.includes('terima') && !aksi.includes('masuk_mo') && <button type="button" className="btn btn-primary" onClick={() => setDialog('terima')}>{t.tahap === 'pengadaan' ? 'Terima & terbitkan OUT' : 'Terima & kunci'}</button>}
                      </div>
                    </div>
                  )}

                  {/* MO yang dikembalikan Pengadaan dikelola Operasi (kirim ulang/batalkan) dari panel yang sama. */}
                  {p.mo_id && ((t.tahap === 'pengadaan' && t.status !== 'belum') || (t.tahap === 'operasi' && aktif)) && <div className="border-t border-border px-5 py-4"><MoPengadaanPanel moId={p.mo_id} onChanged={segarkan} /></div>}

                  {/* Koreksi hanya untuk pengolahan selesai, di tahap milik petugas yang login (kontrak API #9). */}
                  {user && p.status === 'selesai' && t.tahap === role && DATA_MILIK[role] && <KoreksiPanel p={p} jenis={DATA_MILIK[role]} />}

                  {isiMo && <div className="border-t border-border px-5 py-4"><GabungMoForm p={p} onChanged={segarkan} /></div>}

                  {isiDiSini && (
                    <form
                      className="grid gap-3 border-t border-border bg-primary-tint/40 px-5 py-4 md:grid-cols-2"
                      onSubmit={(e: FormEvent) => {
                        e.preventDefault()
                        kirim.mutate({ jenis: isiJenis, values: nilaiForm, aksi: 'kirim' })
                      }}
                    >
                      <p className="text-sm text-slate-600 md:col-span-2">{p.status === 'ditolak' ? 'Perbaiki data sesuai catatan penolakan, lalu kirim ulang.' : `Giliran Anda mengisi data ${isiJenis === 'hgl' ? 'HGL' : 'LHPK'}.`} <span className="text-slate-400">Simpan draft dulu bila belum lengkap; draft tersimpan di server dan bisa dilanjutkan dari HP.</span></p>
                      {isiTahapPertama && <Field label="Makloon"><select className="input" required value={nilaiForm.makloon_user_id} onChange={(e) => setForm({ ...nilaiForm, makloon_user_id: e.target.value })}><option value="">{opsiMakloon.isLoading ? 'Memuat...' : 'Pilih Makloon'}</option>{opsiMakloon.data?.map((m) => <option key={m.id} value={m.id}>{m.nama_maklon}</option>)}</select></Field>}
                      {isiJenis === 'hgl'
                        ? <HglFields values={nilaiForm} onChange={setForm} />
                        : <LhpkFields values={nilaiForm} onChange={setForm} hglKg={p.hgl?.hgl_kg} />}
                      <DokumenFoto label={isiJenis === 'hgl' ? 'Foto Nota Timbang' : 'Foto LHPK/HPK'} file={file} onChange={setFile} savedSrc={(isiJenis === 'hgl' ? p.hgl : p.lhpk)?.foto[0]?.url} />
                      <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4 md:col-span-2"><button type="button" className="btn btn-ghost border border-border bg-white" disabled={kirim.isPending} onClick={() => kirim.mutate({ jenis: isiJenis, values: nilaiForm, aksi: 'draft' })}>{kirim.isPending ? 'Menyimpan...' : 'Simpan draft'}</button><button className="btn btn-primary" disabled={kirim.isPending}>{kirim.isPending ? 'Mengirim...' : `Kirim ke ${TAHAP_LABEL[p.tahapan[i + 1]?.tahap] ?? 'tahap berikutnya'}`}</button></div>
                    </form>
                  )}
                </section>
              </li>
            )
          })}
        </ol>

        <div className="flex justify-end"><Link to="/pengolahan-gabah" className="btn btn-ghost border border-border">Kembali ke daftar</Link></div>
      </div>

      <ConfirmDialog
        open={dialog === 'terima'}
        title="Terima data tahap ini?"
        description={<>Data <strong>{tahapDiperiksa ? TAHAP_LABEL[tahapDiperiksa] : ''}</strong> akan dikunci dan tidak bisa diubah lagi.{p.current_stage === 'pengadaan' ? ' Nomor OUT diterbitkan otomatis dan seluruh data pengolahan terkunci.' : ''}</>}
        confirmLabel={p.current_stage === 'pengadaan' ? 'Terima & terbitkan OUT' : 'Terima & kunci'}
        loading={terima.isPending}
        confirmDisabled={p.current_stage === 'pengadaan' && !tanggalOut}
        error={errorAksi || null}
        onCancel={() => { setDialog(null); terima.reset() }}
        onConfirm={() => terima.mutate()}
      >
        {p.current_stage === 'pengadaan' && <Field label="Tanggal OUT"><input className="input" type="date" required value={tanggalOut} onChange={(e) => setTanggalOut(e.target.value)} /></Field>}
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog === 'tolak'}
        title="Tolak dan kembalikan?"
        description={<>Pengolahan dikembalikan ke tahap <strong>{tahapDiperiksa ? TAHAP_LABEL[tahapDiperiksa] : ''}</strong> untuk diperbaiki.</>}
        confirmLabel="Kirim penolakan"
        confirmVariant="danger"
        loading={tolak.isPending}
        confirmDisabled={alasan.trim().length < 5}
        error={errorAksi || null}
        onCancel={() => { setDialog(null); setAlasan(''); tolak.reset() }}
        onConfirm={() => tolak.mutate()}
      >
        <textarea className="input mt-3 min-h-24" maxLength={500} placeholder="Alasan penolakan (minimal 5 karakter)" value={alasan} onChange={(e) => setAlasan(e.target.value)} />
      </ConfirmDialog>
    </div>
  )
}
