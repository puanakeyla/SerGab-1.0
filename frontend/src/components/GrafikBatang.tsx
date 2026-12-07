import { useState } from 'react'

export type SeriGrafik = { nama: string; warna: string }
export type BarisGrafik = { label: string; sub?: string; nilai: number[]; sorot?: boolean }

type Props = {
  judulTabel: string
  seri: SeriGrafik[]
  baris: BarisGrafik[]
  format: (v: number) => string
  kosong?: string
}

/**
 * Batang horizontal (tunggal atau bertumpuk) tanpa pustaka grafik: label kiri, total di ujung,
 * tooltip per segmen, legenda bila >= 2 seri, dan tabel data sebagai tampilan alternatif.
 */
export default function GrafikBatang({ judulTabel, seri, baris, format, kosong = 'Belum ada data.' }: Props) {
  const [hover, setHover] = useState<{ b: number; s: number; x: number; y: number; balik: boolean } | null>(null)
  const maks = Math.max(1, ...baris.map((b) => b.nilai.reduce((a, v) => a + Math.max(0, v), 0)))

  if (baris.length === 0) return <p className="py-6 text-center text-sm text-muted">{kosong}</p>

  return (
    <div className="relative" onMouseLeave={() => setHover(null)}>
      {seri.length > 1 && (
        <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
          {seri.map((s) => (
            <li key={s.nama} className="flex items-center gap-1.5">
              <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: s.warna }} />
              {s.nama}
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-2.5" role="img" aria-label={`Grafik ${judulTabel}. Rincian angka ada di tabel data di bawahnya.`}>
        {baris.map((b, bi) => {
          const total = b.nilai.reduce((a, v) => a + Math.max(0, v), 0)
          return (
            <div key={b.label} className="grid grid-cols-[minmax(7rem,11rem)_1fr] items-center gap-3">
              <div className="min-w-0 text-right">
                <div className={`truncate text-xs ${b.sorot ? 'font-bold text-primary-dark' : 'font-semibold text-slate-600'}`} title={b.label}>{b.label}</div>
                {b.sub && <div className="truncate text-[0.68rem] text-muted">{b.sub}</div>}
              </div>
              <div className="flex items-center gap-2">
                <div className="flex h-5 min-w-0 gap-[2px]" style={{ width: `${(total / maks) * 100}%` }}>
                  {b.nilai.map((v, si) => v > 0 && (
                    <div
                      key={si}
                      className="h-full cursor-default transition-opacity first:rounded-l-[2px] last:rounded-r-[4px]"
                      style={{ flexGrow: v, flexBasis: 0, minWidth: 3, background: seri[si].warna, opacity: hover && (hover.b !== bi || hover.s !== si) ? 0.45 : 1 }}
                      onMouseMove={(e) => {
                        const r = e.currentTarget.closest('.relative')!.getBoundingClientRect()
                        setHover({ b: bi, s: si, x: e.clientX - r.left, y: e.clientY - r.top, balik: e.clientX - r.left > r.width - 200 })
                      }}
                    />
                  ))}
                </div>
                <span className="shrink-0 text-xs font-semibold tabular-nums text-ink">{format(total)}</span>
              </div>
            </div>
          )
        })}
      </div>

      {hover && (
        <div className="pointer-events-none absolute z-10 rounded-lg border border-border bg-white px-3 py-2 text-xs shadow-lg" style={{ left: hover.balik ? undefined : hover.x + 12, right: hover.balik ? `calc(100% - ${hover.x - 12}px)` : undefined, top: hover.y + 12 }}>
          <div className="mb-1 font-bold text-primary-dark">{baris[hover.b].label}</div>
          {seri.map((s, si) => (
            <div key={s.nama} className={`flex items-center gap-2 ${si === hover.s ? 'font-bold text-ink' : 'text-slate-500'}`}>
              <span aria-hidden className="h-2 w-2 rounded-sm" style={{ background: s.warna }} />
              <span className="flex-1">{s.nama}</span>
              <span className="tabular-nums">{format(baris[hover.b].nilai[si])}</span>
            </div>
          ))}
        </div>
      )}

      <details className="mt-3 text-xs">
        <summary className="cursor-pointer font-semibold text-primary">Lihat tabel data</summary>
        <div className="data-table-wrap mt-2">
          <table className="data-table">
            <thead><tr><th>{judulTabel}</th>{seri.map((s) => <th key={s.nama} className="text-right">{s.nama}</th>)}{seri.length > 1 && <th className="text-right">Total</th>}</tr></thead>
            <tbody>
              {baris.map((b) => (
                <tr key={b.label}>
                  <td>{b.label}</td>
                  {b.nilai.map((v, i) => <td key={i} className="text-right tabular-nums">{format(v)}</td>)}
                  {seri.length > 1 && <td className="text-right font-semibold tabular-nums">{format(b.nilai.reduce((a, v) => a + v, 0))}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}
