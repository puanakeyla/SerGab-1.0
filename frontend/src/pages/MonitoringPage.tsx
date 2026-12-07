import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import api from '../lib/api'
import GrafikBatang, { type SeriGrafik } from '../components/GrafikBatang'
import { SkeletonMakloonGroups, SkeletonSebaranTahap } from '../components/Skeleton'
import { useRekapMakloon } from '../hooks/useRekapMakloon'
import { aktifPerWilayah, komposisiGabah, type MakloonGroup } from '../lib/monitoring'
import { hitungTotalNeraca } from '../lib/neracaMakloon'

type StageCount = { stage: string; label: string; total: number }
type SebaranTahap = { skema: 'TJP' | 'MPP'; stages: StageCount[] }
type SkemaFilter = 'semua' | 'TJP' | 'MPP'

// Palet tervalidasi (dataviz validate_palette.js, mode terang): TJP biru, MPP emas.
const WARNA = { TJP: '#3E64B8', MPP: '#E0A02A' }
const SERI_SKEMA: SeriGrafik[] = [{ nama: 'TJP', warna: WARNA.TJP }, { nama: 'MPP', warna: WARNA.MPP }]
// Tahap berurutan -> satu hue, gelap ke terang.
const SERI_GABAH: SeriGrafik[] = [
  { nama: 'Sudah diolah', warna: '#24438A' },
  { nama: 'Sudah IN, belum diolah', warna: '#5C82D1' },
  { nama: 'Belum IN', warna: '#B7C9EE' },
]

const REFRESH = { refetchInterval: 10000, refetchIntervalInBackground: true, refetchOnWindowFocus: true, staleTime: 0 }
const angka = (v: number) => new Intl.NumberFormat('id-ID').format(v)
const ton = (kg: number) => `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(kg / 1000)} ton`
const persen = (v: number) => `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(v)}%`

export default function MonitoringPage() {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<SkemaFilter>('semua')

  const sebaranQ = useQuery({
    queryKey: ['monitoring-sebaran-tahap'],
    queryFn: async () => (await api.get<{ data: SebaranTahap[] }>('/api/monitoring/sebaran-tahap')).data.data,
    ...REFRESH,
  })
  const makloonQ = useQuery({
    queryKey: ['monitoring-makloon'],
    queryFn: async () => (await api.get<{ data: MakloonGroup[] }>('/api/monitoring/makloon')).data.data,
    ...REFRESH,
  })
  const rekapQ = useRekapMakloon()

  const sebaran = sebaranQ.data ?? []
  const groups = makloonQ.data ?? []
  const rekap = rekapQ.data ?? []

  const aktif = Object.fromEntries(sebaran.map((s) => [s.skema, s.stages.reduce((a, t) => a + t.total, 0)])) as Record<'TJP' | 'MPP', number>
  const semuaMakloon = groups.flatMap((g) => g.makloon)
  const makloonSibuk = semuaMakloon.filter((m) => m.transaksi_aktif.TJP + m.transaksi_aktif.MPP > 0).length
  const total = hitungTotalNeraca(rekap)
  const wilayah = aktifPerWilayah(groups)
  const komposisi = komposisiGabah(rekap)
  const diperbarui = Math.max(sebaranQ.dataUpdatedAt, makloonQ.dataUpdatedAt)

  const q = search.trim().toLowerCase()
  const filteredGroups = groups
    .map((g) => ({ ...g, makloon: g.makloon.filter((m) => (filter === 'semua' || m.transaksi_aktif[filter] > 0) && (!q || (m.nama_maklon ?? '').toLowerCase().includes(q))) }))
    .filter((g) => g.makloon.length > 0)

  return (
    <div className="page-shell">
      <div className="page-container space-y-5">
        <header className="page-header">
          <div>
            <h1 className="page-title">Monitoring SERGAB</h1>
            <p className="page-subtitle">Posisi transaksi berjalan, alur gabah, dan beban tiap makloon.</p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-white px-3 py-1 text-xs font-semibold text-slate-600">
            <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" /><span className="relative inline-flex h-2 w-2 rounded-full bg-success" /></span>
            Langsung · {diperbarui ? new Date(diperbarui).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : 'memuat'}
          </span>
        </header>

        <div className="stats-grid xl:grid-cols-5">
          <Kpi label="Transaksi berjalan" nilai={angka((aktif.TJP ?? 0) + (aktif.MPP ?? 0))} catatan={<><Titik warna={WARNA.TJP} />TJP {angka(aktif.TJP ?? 0)} · <Titik warna={WARNA.MPP} />MPP {angka(aktif.MPP ?? 0)}</>} />
          <Kpi label="Makloon sedang bekerja" nilai={angka(makloonSibuk)} catatan={`dari ${angka(semuaMakloon.length)} makloon terdaftar`} />
          <Kpi label="Gabah diterima" nilai={ton(total.gabah_diterima)} catatan={`${persen(total.persentase_olah)} sudah diolah`} />
          <Kpi label="Stok real di makloon" nilai={ton(total.stok_real)} catatan="Sudah IN − sudah diolah" />
          <Kpi label="Rendemen gabungan" nilai={persen(total.rendemen)} catatan={`HGL ${ton(total.hgl)}`} />
        </div>

        <Panel judul="Sebaran tahap saat ini" sub="Transaksi berjalan per tahap. Tahap dengan antrean terbanyak ditebalkan — biasanya di situlah alur tersendat.">
          {sebaranQ.isLoading ? <SkeletonSebaranTahap /> : (
            <div className="grid gap-6 lg:grid-cols-2">
              {sebaran.map((s) => {
                const puncak = Math.max(0, ...s.stages.map((t) => t.total))
                return (
                  <div key={s.skema}>
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="flex items-center gap-2 text-sm font-bold text-primary-dark"><Titik warna={WARNA[s.skema]} />Skema {s.skema}</h3>
                      <span className="badge">{angka(aktif[s.skema] ?? 0)} berjalan</span>
                    </div>
                    <GrafikBatang
                      judulTabel={`Tahap ${s.skema}`}
                      seri={[{ nama: 'Transaksi', warna: WARNA[s.skema] }]}
                      baris={s.stages.map((t) => ({ label: t.label, nilai: [t.total], sorot: puncak > 0 && t.total === puncak }))}
                      format={angka}
                    />
                  </div>
                )
              })}
            </div>
          )}
        </Panel>

        <div className="grid gap-5 xl:grid-cols-2">
          <Panel judul="Alur gabah" sub="Berapa gabah yang sudah melewati tiap titik. Selisih antar-batang = yang masih tertahan.">
            <GrafikBatang
              judulTabel="Titik alur"
              seri={[{ nama: 'Gabah', warna: WARNA.TJP }]}
              baris={[
                { label: 'Diterima', nilai: [total.gabah_diterima] },
                { label: 'Sudah IN', sub: `${persen(pct(total.gabah_sudah_in, total.gabah_diterima))} dari diterima`, nilai: [total.gabah_sudah_in] },
                { label: 'Sudah SPP', sub: `${persen(pct(total.gabah_spp, total.gabah_diterima))} dari diterima`, nilai: [total.gabah_spp] },
                { label: 'Sudah diolah', sub: `${persen(total.persentase_olah)} dari sudah IN`, nilai: [total.olah_selesai] },
              ]}
              format={ton}
              kosong={rekapQ.isLoading ? 'Memuat...' : 'Belum ada gabah diterima.'}
            />
          </Panel>

          <Panel judul="Transaksi berjalan per wilayah" sub="Kabupaten asal makloon, TJP dan MPP bertumpuk.">
            {makloonQ.isLoading ? <SkeletonMakloonGroups count={1} /> : (
              <GrafikBatang
                judulTabel="Wilayah"
                seri={SERI_SKEMA}
                baris={wilayah.map((w) => ({ label: w.wilayah, sub: `${w.makloon} makloon`, nilai: [w.TJP, w.MPP] }))}
                format={angka}
                kosong="Tidak ada transaksi berjalan."
              />
            )}
          </Panel>
        </div>

        <Panel judul="10 makloon dengan gabah terbanyak" sub="Gabah diterima tiap makloon dipecah menurut posisinya sekarang. Batang terang panjang = banyak gabah belum masuk gudang.">
          <GrafikBatang
            judulTabel="Makloon"
            seri={SERI_GABAH}
            baris={komposisi.map((k) => ({ label: k.nama, sub: k.wilayah ?? undefined, nilai: k.nilai }))}
            format={ton}
            kosong={rekapQ.isLoading ? 'Memuat...' : 'Belum ada gabah diterima.'}
          />
        </Panel>

        <Panel
          judul="Makloon terdaftar"
          sub="Jumlah transaksi berjalan per makloon, dikelompokkan per kabupaten."
          aksi={
            <div className="flex flex-wrap gap-2">
              {(['semua', 'TJP', 'MPP'] as const).map((item) => (
                <button key={item} type="button" className={`btn ${filter === item ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setFilter(item)}>
                  {item === 'semua' ? 'Semua' : `Ada ${item}`}
                </button>
              ))}
            </div>
          }
        >
          <input className="input mb-4" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama makloon" />
          {makloonQ.isLoading && <SkeletonMakloonGroups />}
          {!makloonQ.isLoading && filteredGroups.length === 0 && <div className="empty-state"><div className="empty-title">Tidak ada makloon sesuai filter</div></div>}
          <div className="space-y-4">
            {filteredGroups.map((group) => (
              <details key={group.wilayah} className="rounded-lg border border-border bg-white" open>
                <summary className="cursor-pointer px-4 py-3 text-sm font-bold text-primary-dark">{group.wilayah} ({group.makloon.length} makloon)</summary>
                <div className="data-table-wrap mx-4 mb-4">
                  <table className="data-table">
                    <thead><tr><th>Nama Makloon</th><th>Kecamatan</th><th>Status</th><th className="text-right">TJP Berjalan</th><th className="text-right">MPP Berjalan</th></tr></thead>
                    <tbody>
                      {group.makloon.map((item) => (
                        <tr key={item.id}>
                          <td className="font-semibold text-primary-dark">{item.nama_maklon ?? '-'}</td>
                          <td>{item.kecamatan ?? '-'}</td>
                          <td><span className={`badge ${item.is_active ? 'badge-success' : 'badge-danger'}`}>{item.is_active ? 'Aktif' : 'Nonaktif'}</span></td>
                          <td className="text-right tabular-nums">{item.transaksi_aktif.TJP}</td>
                          <td className="text-right tabular-nums">{item.transaksi_aktif.MPP}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  )
}

const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : 0)

function Titik({ warna }: { warna: string }) {
  return <span aria-hidden className="mr-1 inline-block h-2 w-2 rounded-sm align-middle" style={{ background: warna }} />
}

function Kpi({ label, nilai, catatan }: { label: string; nilai: string; catatan: ReactNode }) {
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{nilai}</div>
      <div className="mt-1 text-xs text-muted">{catatan}</div>
    </div>
  )
}

function Panel({ judul, sub, aksi, children }: { judul: string; sub: string; aksi?: ReactNode; children: ReactNode }) {
  return (
    <section className="panel panel-pad">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="section-title">{judul}</h2>
          <p className="page-subtitle">{sub}</p>
        </div>
        {aksi}
      </div>
      {children}
    </section>
  )
}
