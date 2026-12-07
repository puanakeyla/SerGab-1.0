import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import type { PengolahanGabah } from '../hooks/usePengolahanGabah'
import api from '../lib/api'
import { apiErrorMessage } from '../lib/apiError'
import { downloadXlsx, type ExportColumn } from '../lib/exportXlsx'
import { TAHAP_LABEL } from '../lib/pengolahan'
import { formatDesimal } from '../lib/poFormat'
import { hitungRowSpan, kunciGabung, potongGrup, type GrupBaris } from '../lib/tabelGabung'

type Kolom = ExportColumn<PengolahanGabah> & { angka?: boolean }

/**
 * Sel sebuah tahap tampil "-" selama datanya belum diterima tahap berikutnya (pola Rekap Sergab):
 * angka yang masih bisa diubah petugas bukan angka rekap.
 */
const hgl = (p: PengolahanGabah) => (p.hgl?.locked_at ? p.hgl : null)
const lhpk = (p: PengolahanGabah) => (p.lhpk?.locked_at ? p.lhpk : null)
const angka = (v: string | null | undefined) => (v === null || v === undefined || v === '' ? null : Number(v))

function labelStatus(p: PengolahanGabah) {
  if (p.status === 'selesai') return 'Selesai'
  const tahap = TAHAP_LABEL[p.current_stage] ?? p.current_stage
  return p.status === 'ditolak' ? `Ditolak · ${tahap}` : `Tahap ${tahap}`
}

/** Satu definisi kolom untuk layar DAN ekspor, supaya berkas tidak pernah bercerita beda. */
const KOLOM: Kolom[] = [
  { key: 'no_pengolahan', label: 'ID Pengolahan', value: (p) => p.no_pengolahan },
  { key: 'alur', label: 'Alur', value: (p) => p.alur },
  { key: 'makloon', label: 'Makloon', value: (p) => p.makloon?.nama_maklon ?? '' },
  { key: 'gudang', label: 'Gudang', value: (p) => p.gudang?.nama_gudang ?? '' },
  { key: 'status', label: 'Status', value: labelStatus },
  { key: 'tanggal_terima', label: 'Tgl Masuk Gudang', tanggal: true, value: (p) => hgl(p)?.tanggal_terima ?? '-' },
  { key: 'hgl_kg', label: 'Kuantum HGL (fisik)', angka: true, value: (p) => angka(hgl(p)?.hgl_kg) },
  { key: 'estimasi_gabah_kg', label: 'Estimasi Gabah', angka: true, value: (p) => angka(hgl(p)?.estimasi_gabah_kg) },
  { key: 'plat_mobil', label: 'Plat', value: (p) => hgl(p)?.plat_mobil ?? '-' },
  { key: 'supir', label: 'Supir', value: (p) => hgl(p)?.supir ?? '-' },
  { key: 'no_lhpk', label: 'No. LHPK', value: (p) => lhpk(p)?.no_lhpk ?? '-' },
  { key: 'tanggal_lhpk', label: 'Tgl LHPK', tanggal: true, value: (p) => lhpk(p)?.tanggal_lhpk ?? '-' },
  { key: 'kuantum_olah_kg', label: 'Kuantum Olah', angka: true, value: (p) => angka(lhpk(p)?.kuantum_olah_kg) },
  { key: 'ka1', label: 'KA 1', angka: true, value: (p) => angka(lhpk(p)?.ka1) },
  { key: 'ka2', label: 'KA 2', angka: true, value: (p) => angka(lhpk(p)?.ka2) },
  { key: 'ka3', label: 'KA 3', angka: true, value: (p) => angka(lhpk(p)?.ka3) },
  { key: 'broken_kg', label: 'Broken', angka: true, value: (p) => angka(lhpk(p)?.broken_kg) },
  { key: 'menir_kg', label: 'Menir', angka: true, value: (p) => angka(lhpk(p)?.menir_kg) },
  { key: 'katul_kg', label: 'Katul', angka: true, value: (p) => angka(lhpk(p)?.katul_kg) },
  { key: 'rendemen', label: 'Rendemen (%)', angka: true, value: (p) => (hgl(p) && lhpk(p) ? p.rendemen : null) },
  { key: 'no_mo', label: 'No. MO', value: (p) => p.no_mo ?? '-' },
  { key: 'no_out', label: 'No. OUT', value: (p) => p.no_out ?? '-' },
  { key: 'tanggal_out', label: 'Tgl OUT', tanggal: true, value: (p) => p.tanggal_out ?? '-' },
]

const GRUP: GrupBaris<PengolahanGabah> = { kunci: (p) => p.alur, label: (alur, n) => `${alur} — ${n} pengolahan` }

/** Baris masuk rekap setelah data tahap pertamanya diterima (GDG: HGL, UBJ: LHPK). */
const masukRekap = (p: PengolahanGabah) => (p.alur === 'GDG' ? !!hgl(p) : !!lhpk(p))

/**
 * Seluruh pengolahan diambil per 100 (batas per_page server) lalu disaring di browser.
 * ponytail: memuat semua baris; ganti ke endpoint rekap berpaginasi (kontrak API #27) kalau
 * datanya sudah ribuan dan halaman terasa lambat.
 */
async function ambilSemua(): Promise<PengolahanGabah[]> {
  const hasil: PengolahanGabah[] = []
  for (let page = 1; ; page += 1) {
    const { data } = await api.get<{ data: PengolahanGabah[]; meta: { last_page: number } }>('/api/pengolahan-gabah', { params: { per_page: 100, page } })
    hasil.push(...data.data)
    if (page >= data.meta.last_page) return hasil
  }
}

function urut(a: PengolahanGabah, b: PengolahanGabah) {
  if (a.alur !== b.alur) return a.alur === 'GDG' ? -1 : 1
  // Tanggal masuk gudang terbaru dulu; tanggal yang sama jadi berdampingan dan selnya digabung.
  return (hgl(b)?.tanggal_terima ?? '').localeCompare(hgl(a)?.tanggal_terima ?? '') || b.id - a.id
}

function tampil(k: Kolom, p: PengolahanGabah) {
  const v = k.value(p)
  if (v === null || v === undefined || v === '') return '-'
  return typeof v === 'number' ? formatDesimal(v) : v
}

const kgTotal = (rows: PengolahanGabah[]) => rows.reduce((n, p) => n + (angka(hgl(p)?.hgl_kg) ?? 0), 0)

export default function RekapPengolahanPage() {
  const semua = useQuery({ queryKey: ['pengolahan-gabah', 'rekap'], queryFn: ambilSemua, meta: { galatSendiri: true }, })
  const [cari, setCari] = useState('')
  const [filter, setFilter] = useState({ alur: '', makloon: '', gudang: '', status: '' })
  const [mengekspor, setMengekspor] = useState(false)

  const rekap = useMemo(() => (semua.data ?? []).filter(masukRekap).sort(urut), [semua.data])
  const opsi = useMemo(() => ({
    alur: ['GDG', 'UBJ'],
    makloon: [...new Set(rekap.map((p) => p.makloon?.nama_maklon ?? ''))].filter(Boolean).sort(),
    gudang: [...new Set(rekap.map((p) => p.gudang?.nama_gudang ?? ''))].filter(Boolean).sort(),
    status: [...new Set(rekap.map(labelStatus))].sort(),
  }), [rekap])

  const rows = useMemo(() => {
    const q = cari.trim().toLowerCase()
    return rekap.filter((p) =>
      (!filter.alur || p.alur === filter.alur)
      && (!filter.makloon || p.makloon?.nama_maklon === filter.makloon)
      && (!filter.gudang || p.gudang?.nama_gudang === filter.gudang)
      && (!filter.status || labelStatus(p) === filter.status)
      && (!q || KOLOM.some((k) => String(k.value(p) ?? '').toLowerCase().includes(q))))
  }, [rekap, cari, filter])

  const grup = potongGrup(rows, GRUP.kunci)
  const gdg = rekap.filter((p) => p.alur === 'GDG')
  const ubj = rekap.filter((p) => p.alur === 'UBJ')
  const adaFilter = cari !== '' || Object.values(filter).some(Boolean)

  async function ekspor() {
    setMengekspor(true)
    try {
      await downloadXlsx('rekap-pengolahan', rows, KOLOM, GRUP)
    } catch {
      toast.error('Ekspor gagal, tidak ada berkas yang diunduh. Coba lagi.')
    } finally {
      setMengekspor(false)
    }
  }

  return (
    <main className="mx-auto max-w-[96rem] space-y-6 px-6 py-8">
      <section className="panel panel-pad space-y-4">
        <div className="toolbar-card">
          <div>
            <p className="text-[0.68rem] font-bold uppercase tracking-[0.18em] text-accent">Rekap</p>
            <h1 className="section-title mt-1">Rekap Pengolahan</h1>
            <p className="page-subtitle">GDG dan UBJ dalam satu tabel, masing-masing di bawah pita judulnya. Sebuah baris baru masuk rekap setelah data tahap pertamanya <strong>diterima</strong>; sel tahap yang belum diterima tampil “-”.</p>
          </div>
          <span className="badge">{rekap.length} baris</span>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {([['Total GDG', String(gdg.length)], ['Total UBJ', String(ubj.length)], ['Total beras HGL', `${formatDesimal(kgTotal(rekap))} kg`]] as const).map(([label, nilai]) => (
            <div key={label} className="rounded-xl border border-border bg-surface px-5 py-4">
              <div className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500">{label}</div>
              <div className="mt-1 text-2xl font-extrabold text-primary-dark">{nilai}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="panel panel-pad space-y-4">
        <div className="toolbar-card">
          <div>
            <h2 className="section-title">Tabel Rekap Pengolahan</h2>
            <p className="page-subtitle">Satu baris = satu pengolahan, GDG lalu UBJ · {KOLOM.length} kolom · {rows.length} baris</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="badge">Beras HGL GDG: {formatDesimal(kgTotal(gdg))} kg</span>
            <span className="badge">Beras HGL UBJ: {formatDesimal(kgTotal(ubj))} kg</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <input className="input max-w-xs bg-white" placeholder="Cari di tabel..." value={cari} onChange={(e) => setCari(e.target.value)} aria-label="Cari di tabel" />
            {(['alur', 'makloon', 'gudang', 'status'] as const).map((f) => (
              <select key={f} className="input w-auto max-w-[14rem] bg-white" value={filter[f]} onChange={(e) => setFilter({ ...filter, [f]: e.target.value })} aria-label={`Filter ${f}`}>
                <option value="">{f === 'alur' ? 'Semua alur' : f === 'makloon' ? 'Semua makloon' : f === 'gudang' ? 'Semua gudang' : 'Semua status'}</option>
                {opsi[f].map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            ))}
            {adaFilter && <button type="button" className="text-xs font-semibold text-muted underline hover:text-primary-dark" onClick={() => { setCari(''); setFilter({ alur: '', makloon: '', gudang: '', status: '' }) }}>Bersihkan filter</button>}
          </div>
          <button type="button" onClick={() => void ekspor()} disabled={rows.length === 0 || mengekspor} className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-xs font-bold text-primary-dark shadow-sm transition-all hover:bg-primary hover:text-white disabled:cursor-not-allowed disabled:opacity-50">
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M10 3v10m0 0 3.5-3.5M10 13l-3.5-3.5M3.5 15.5h13" /></svg>
            {mengekspor ? 'Menyiapkan...' : `Ekspor Excel (${rows.length} baris)`}
          </button>
        </div>

        {semua.isLoading && <p className="panel px-4 py-3 text-sm text-muted">Memuat rekap pengolahan...</p>}
        {semua.error && <p className="alert-danger">{apiErrorMessage(semua.error, 'Gagal memuat rekap pengolahan.')}</p>}
        {!semua.isLoading && !semua.error && rows.length === 0 && (
          <div className="empty-state">
            <div className="empty-title">{rekap.length === 0 ? 'Belum ada pengolahan di rekap' : 'Tidak ada baris yang cocok'}</div>
            <p className="empty-copy">{rekap.length === 0 ? 'Baris muncul setelah data tahap pertamanya diterima.' : 'Coba kata kunci atau filter lain.'}</p>
          </div>
        )}

        {rows.length > 0 && (
          <div className="max-h-[72vh] overflow-auto rounded-lg border border-border">
            <table className="w-full border-collapse whitespace-nowrap text-[0.8125rem]">
              <thead className="sticky top-0 z-20 bg-primary-tint text-left text-primary-dark">
                <tr>
                  <th className="border-b border-r border-border px-3 py-2 text-center">#</th>
                  {KOLOM.map((k) => <th key={k.key} className={`border-b border-r border-border px-3 py-2 font-bold ${k.angka ? 'text-right' : ''}`}>{k.label}</th>)}
                  <th className="border-b border-border px-3 py-2 text-center">Aksi</th>
                </tr>
              </thead>
              {grup.map((g) => {
                const spans = KOLOM.map((k) => { const kunci = kunciGabung(k); return kunci ? hitungRowSpan(g.rows, kunci) : null })
                const awal = rows.indexOf(g.rows[0])
                return (
                  <tbody key={g.kunci}>
                    <tr><th colSpan={KOLOM.length + 2} className="border-b border-border bg-[#F3E3BC] px-3 py-2 text-left font-bold text-primary-dark">{GRUP.label(g.kunci, g.rows.length)}</th></tr>
                    {g.rows.map((p, r) => (
                      <tr key={p.id} className="odd:bg-white even:bg-surface hover:bg-primary-tint/50">
                        <td className="border-b border-r border-border px-3 py-2 text-center tabular-nums text-muted">{awal + r + 1}</td>
                        {KOLOM.map((k, i) => {
                          const span = spans[i]?.[r]
                          if (span === 0) return null
                          return <td key={k.key} rowSpan={span && span > 1 ? span : undefined} className={`border-b border-r border-border px-3 py-2 ${k.angka ? 'text-right tabular-nums' : ''} ${span && span > 1 ? 'bg-white align-middle font-semibold' : ''}`}>{tampil(k, p)}</td>
                        })}
                        <td className="border-b border-border px-3 py-2 text-center"><Link to={`/pengolahan-gabah/${p.id}`} className="btn btn-ghost border border-border px-3 py-1 text-xs">Dokumen</Link></td>
                      </tr>
                    ))}
                  </tbody>
                )
              })}
            </table>
          </div>
        )}
      </section>
    </main>
  )
}
