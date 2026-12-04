// npm run test:lib
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buatSheetXml, buatXlsx, namaKolom, seriTanggal, type ExportColumn } from './exportXlsx.ts'
import { hitungRowSpan, kunciGabung } from './tabelGabung.ts'

type Baris = { id: string; skema: string; pemasok: string; tgl: string | null; kg: number | null }

const BARIS: Baris[] = [
  { id: '1', skema: 'TJP', pemasok: '0419119', tgl: '1/5/2026', kg: 2.4 },
  { id: '2', skema: 'TJP', pemasok: 'A & <B>\u0001', tgl: '1/5/2026', kg: 9487 },
  { id: '3', skema: 'MPP', pemasok: '=1+1', tgl: '1/5/2026', kg: null },
]

const KOLOM: ExportColumn<Baris>[] = [
  { key: 'id', label: 'ID', value: (r) => r.id },
  { key: 'pemasok', label: 'Pemasok', value: (r) => r.pemasok },
  { key: 'tgl', label: 'Tanggal', value: (r) => r.tgl, tanggal: true },
  { key: 'kg', label: 'Kg', value: (r) => r.kg },
]

const GRUP = { kunci: (r: Baris) => r.skema, label: (k: string, n: number) => `${k} — ${n} transaksi` }

test('nama kolom melewati Z', () => {
  assert.deepEqual([0, 25, 26, 51, 52, 701, 702].map(namaKolom), ['A', 'Z', 'AA', 'AZ', 'BA', 'ZZ', 'AAA'])
})

test('tanggal Indonesia & ISO menjadi nomor seri Excel yang sama', () => {
  assert.equal(seriTanggal('1/5/2026'), 46143)
  assert.equal(seriTanggal('2026-05-01'), 46143)
  assert.equal(seriTanggal('-'), null)
})

test('nol depan tetap teks, angka tetap angka, karakter ilegal tidak merusak XML', () => {
  const xml = buatSheetXml(BARIS, KOLOM)
  assert.match(xml, /t="inlineStr"><is><t xml:space="preserve">0419119</)
  assert.match(xml, /<v>2\.4<\/v>/)
  assert.match(xml, /<v>9487<\/v>/)
  assert.match(xml, />A &amp; &lt;B&gt;<\/t>/)
  // Isian pengguna yang mirip rumus tidak boleh jadi rumus hidup di Excel.
  assert.match(xml, />=1\+1<\/t>/)
  assert.doesNotMatch(xml, /<f>/)
})

test('pita per skema, dan sel tidak digabung melewati batas skema', () => {
  const xml = buatSheetXml(BARIS, KOLOM, GRUP)
  assert.match(xml, />TJP — 2 transaksi</)
  assert.match(xml, />MPP — 1 transaksi</)
  // baris 1 judul, 2 pita TJP, 3-4 data, 5 pita MPP, 6 data
  const merge = [...xml.matchAll(/mergeCell ref="([^"]+)"/g)].map((m) => m[1]).sort()
  assert.deepEqual(merge, ['A2:D2', 'A5:D5', 'C3:C4'])
})

test('kolom tanggal otomatis digabung, sel kosong tidak', () => {
  const kunci = kunciGabung<Baris>({ value: (r) => r.tgl, tanggal: true })!
  assert.equal(kunci(BARIS[0]), '1/5/2026')
  assert.equal(kunci({ ...BARIS[0], tgl: null }), null)
  assert.equal(kunci({ ...BARIS[0], tgl: '-' }), null)
  assert.equal(kunciGabung<Baris>({ value: (r) => r.id }), undefined)
})

test('hitungRowSpan berhenti di batas grup', () => {
  assert.deepEqual(hitungRowSpan(BARIS, (r) => r.tgl, (r) => r.skema), [2, 0, 1])
  assert.deepEqual(hitungRowSpan(BARIS, (r) => r.tgl), [3, 0, 0])
})

test('keluaran berupa berkas zip', async () => {
  const b = new Uint8Array(await (await buatXlsx(BARIS, KOLOM, GRUP)).arrayBuffer())
  assert.deepEqual([...b.slice(0, 4)], [0x50, 0x4b, 3, 4])
})
