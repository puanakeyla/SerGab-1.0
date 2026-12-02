import api from './api'
import { kompresFoto } from './uploadFoto'
import type { PengolahanGabah } from '../hooks/usePengolahanGabah'

export type FormFields = Record<string, string>

export const TAHAP_LABEL: Record<string, string> = {
  gudang: 'Gudang',
  ub_jastasma: 'UB Jastasma',
  operasi: 'Operasi',
  pengadaan: 'Pengadaan',
  selesai: 'Selesai',
}

export const kg = (v: string | null | undefined) =>
  v ? `${Number(v).toLocaleString('id-ID', { maximumFractionDigits: 2 })} kg` : '—'

/** Rendemen = HGL / kuantum olah × 100, rumus sama dengan backend (PengolahanGabahResource). */
export function hitungRendemen(hglKg: string | null | undefined, olahKg: string | null | undefined) {
  const hgl = Number(hglKg), olah = Number(olahKg)
  return hglKg && olah > 0 ? `${(Math.round((hgl / olah) * 10000) / 100).toLocaleString('id-ID')}%` : '—'
}

/** Isian awal form HGL dari data tersimpan (untuk perbaikan setelah ditolak). */
export function hglDari(p: PengolahanGabah): FormFields {
  const h = p.hgl
  return { tanggal_terima: h?.tanggal_terima ?? '', hgl_kg: h?.hgl_kg ?? '', estimasi_gabah_kg: h?.estimasi_gabah_kg ?? '', plat_mobil: h?.plat_mobil ?? '', supir: h?.supir ?? '' }
}

export function lhpkDari(p: PengolahanGabah): FormFields {
  const l = p.lhpk
  return { no_lhpk: l?.no_lhpk ?? '', tanggal_lhpk: l?.tanggal_lhpk ?? '', kuantum_olah_kg: l?.kuantum_olah_kg ?? '', ka1: l?.ka1 ?? '', ka2: l?.ka2 ?? '', ka3: l?.ka3 ?? '', broken_kg: l?.broken_kg ?? '', menir_kg: l?.menir_kg ?? '', katul_kg: l?.katul_kg ?? '' }
}

const angka = (values: FormFields, keys: string[]) =>
  Object.fromEntries(keys.map((key) => [key, values[key] === '' || values[key] == null ? null : Number(values[key])]))

/** Body request HGL/LHPK: angka dikirim sebagai number, kosong sebagai null. */
export function bodyHgl(v: FormFields) {
  return { ...v, hgl_kg: Number(v.hgl_kg), estimasi_gabah_kg: Number(v.estimasi_gabah_kg) }
}

export function bodyLhpk(v: FormFields) {
  return { ...v, kuantum_olah_kg: Number(v.kuantum_olah_kg), ...angka(v, ['ka1', 'ka2', 'ka3', 'broken_kg', 'menir_kg', 'katul_kg']) }
}

export async function unggahFotoPengolahan(id: number, jenis: string, file: File) {
  const form = new FormData()
  form.append('jenis_foto', jenis)
  form.append('foto', await kompresFoto(file))
  return api.post(`/api/pengolahan-gabah/${id}/foto`, form)
}
