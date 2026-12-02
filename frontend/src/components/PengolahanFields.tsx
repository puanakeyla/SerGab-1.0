import type { ReactNode } from 'react'
import FotoPicker from './FotoPicker'
import type { PengolahanGabah } from '../hooks/usePengolahanGabah'
import { hitungRendemen, kg, type FormFields } from '../lib/pengolahan'

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid gap-1 text-sm font-medium text-slate-700">{label}{children}</label>
}

// Urutan & label sama dengan form HGL mobile (app/pengolahan-gabah.tsx).
const HGL_WAJIB = ['tanggal_terima', 'hgl_kg', 'estimasi_gabah_kg', 'plat_mobil', 'supir']

export function HglFields({ values, onChange }: { values: FormFields; onChange: (value: FormFields) => void }) {
  const text = (key: string, label: string, type = 'text') => <Field key={key} label={label}><input className="input" required={HGL_WAJIB.includes(key)} type={type} min={type === 'number' ? 0 : undefined} step={type === 'number' ? 'any' : undefined} value={values[key] ?? ''} onChange={(e) => onChange({ ...values, [key]: e.target.value })} /></Field>
  return <>{text('tanggal_terima', 'Tanggal masuk', 'date')}{text('hgl_kg', 'Kuantum HGL (kg)', 'number')}{text('estimasi_gabah_kg', 'Estimasi gabah (kg)', 'number')}{text('plat_mobil', 'Plat mobil')}{text('supir', 'Supir')}</>
}

// Urutan & label sama dengan form LHPK mobile (LHPK_FIELDS di mobile/src/components/Pengolahan.tsx).
export function LhpkFields({ values, onChange, hglKg }: { values: FormFields; onChange: (value: FormFields) => void; hglKg?: string | null }) {
  const hariIni = new Date().toISOString().slice(0, 10)
  const text = (key: string, label: string, type = 'number', required = false, placeholder?: string) => <Field key={key} label={label}><input className="input" required={required} type={type} placeholder={placeholder} max={type === 'date' ? hariIni : undefined} min={type === 'number' ? 0 : undefined} step={type === 'number' ? 'any' : undefined} value={values[key] ?? ''} onChange={(e) => onChange({ ...values, [key]: e.target.value })} /></Field>
  return <>
    {text('no_lhpk', 'Nomor LHPK', 'text', true, 'LHPK/00832/02/2026/ADA08001')}
    {text('tanggal_lhpk', 'Tanggal LHPK', 'date', true)}
    {text('kuantum_olah_kg', 'Kuantum gabah yang sudah diolah (kg)', 'number', true)}
    {text('broken_kg', 'Broken (kg)')}
    {text('menir_kg', 'Menir (kg)')}
    {text('katul_kg', 'Katul (kg)')}
    {text('ka1', 'KA1 (%)')}
    {text('ka2', 'KA2 (%)')}
    {text('ka3', 'KA3 (%)')}
    <p className="rounded-lg border border-border bg-white px-4 py-3 text-sm text-slate-500 md:col-span-2">
      Rendemen otomatis: <strong className="text-primary-dark">{hitungRendemen(hglKg, values.kuantum_olah_kg)}</strong>
      {!hglKg && <span className="ml-1 text-xs">(dihitung setelah data HGL Gudang ada)</span>}
    </p>
  </>
}

/**
 * Bagian "Dokumen" di bawah isian form, sama dengan form tahap TJP/MPP (DokumenGrid di
 * TransaksiDetailPage): kotak FotoPicker dengan kamera/galeri dan pratinjau. Foto yang sudah
 * tersimpan tampil sebagai pratinjau sampai pengguna memilih file baru.
 */
export function DokumenFoto({ label, file, onChange, savedSrc }: { label: string; file: File | null; onChange: (file: File | null) => void; savedSrc?: string | null }) {
  return <div className="md:col-span-2">
    <div className="section-title mb-2">Dokumen</div>
    <div className="grid gap-4 md:grid-cols-2">
      <FotoPicker label={label} file={file} onChange={onChange} savedSrc={savedSrc ?? null} />
    </div>
  </div>
}

/** Kotak label/nilai + foto tersimpan, gaya sama dengan detail transaksi. */
function Ringkas({ baris, foto, fotoKosong }: { baris: [string, string][]; foto?: { url: string }; fotoKosong: string }) {
  return <div className="space-y-3">
    <dl className="grid gap-3 sm:grid-cols-2">
      {baris.map(([label, nilai]) => <div key={label} className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
        <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
        <dd className="mt-1 font-medium text-slate-900">{nilai}</dd>
      </div>)}
    </dl>
    <div>
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Foto tersimpan</div>
      {foto
        ? <a href={foto.url} target="_blank" rel="noreferrer"><img src={foto.url} alt="Foto dokumen" className="mt-2 h-32 rounded-lg border border-slate-200 object-cover" /></a>
        : <p className="mt-2 rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500">{fotoKosong}</p>}
    </div>
  </div>
}

export function HglRingkas({ p }: { p: PengolahanGabah }) {
  const h = p.hgl
  if (!h) return null
  return <Ringkas
    baris={[
      ['Makloon', p.makloon?.nama_maklon ?? '—'],
      ['Gudang', p.gudang?.nama_gudang ?? '—'],
      ['Tanggal masuk', h.tanggal_terima],
      ['Kuantum HGL', kg(h.hgl_kg)],
      ['Estimasi gabah', kg(h.estimasi_gabah_kg)],
      ['Plat mobil', h.plat_mobil ?? '—'],
      ['Supir', h.supir ?? '—'],
    ]}
    foto={h.foto[0]}
    fotoKosong="Foto Nota Timbang belum diunggah."
  />
}

export function LhpkRingkas({ p }: { p: PengolahanGabah }) {
  const l = p.lhpk
  if (!l) return null
  const persen = (v: string | null) => (v ? `${v}%` : '—')
  return <Ringkas
    baris={[
      ['Nomor LHPK', l.no_lhpk],
      ['Tanggal LHPK', l.tanggal_lhpk],
      ['Kuantum gabah diolah', kg(l.kuantum_olah_kg)],
      ['Rendemen', p.rendemen === null ? '—' : `${p.rendemen}%`],
      ['KA1 / KA2 / KA3', `${persen(l.ka1)} / ${persen(l.ka2)} / ${persen(l.ka3)}`],
      ['Broken / Menir / Katul', `${kg(l.broken_kg)} / ${kg(l.menir_kg)} / ${kg(l.katul_kg)}`],
    ]}
    foto={l.foto[0]}
    fotoKosong="Foto LHPK belum diunggah."
  />
}
