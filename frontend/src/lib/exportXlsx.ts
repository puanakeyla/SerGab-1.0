// Ekspor tabel ke .xlsx asli, tanpa dependency.
//
// Sengaja bukan CSV: pemisah kolom & desimal CSV ditafsirkan Excel menurut regional Windows, jadi
// berkas yang sama rapi di satu komputer dan menumpuk di satu kolom pada komputer lain -- plus nol
// depan ID Pemasok hilang dan 2.4 terbaca teks. Di .xlsx tipe tiap sel ditulis eksplisit.
import { hitungRowSpan, kunciGabung, potongGrup, type GrupBaris } from './tabelGabung.ts'

export type ExportColumn<T> = {
  key: string
  label: string
  /** Nilai mentah untuk file ekspor (tanpa format tampilan). Number menjadi sel angka. */
  value: (row: T) => string | number | null | undefined
  /** `value` berupa tanggal "d/m/yyyy" atau "yyyy-mm-dd"; diekspor sebagai tanggal Excel, dan digabung bila sama. */
  tanggal?: boolean
  /**
   * Bila diisi, sel kolom ini digabung vertikal selama baris berurutan menghasilkan
   * kunci yang sama. Baris bernilai null tidak pernah digabung.
   */
  mergeKey?: (row: T) => string | null
}

// Indeks ke cellXfs di STYLES.
const GAYA = { teks: 0, kepala: 1, pita: 2, bulat: 3, pecahan: 4, tanggal: 5 } as const

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const PAKET = 'http://schemas.openxmlformats.org/package/2006'
const DOK = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const TIPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml'
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'

const font = (warna?: string) =>
  `<font>${warna ? '<b/>' : ''}<sz val="11"/>${warna ? `<color rgb="${warna}"/>` : ''}<name val="Calibri"/></font>`
const isi = (rgb: string) => `<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/></patternFill></fill>`
const sisi = ['left', 'right', 'top', 'bottom'].map((s) => `<${s} style="thin"><color rgb="FFD5DAE5"/></${s}>`).join('')
const xf = (numFmt: number, idFont: number, idIsi: number, rata = '') =>
  `<xf numFmtId="${numFmt}" fontId="${idFont}" fillId="${idIsi}" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"${rata}/></xf>`

const STYLES = `${XML}<styleSheet xmlns="${NS}">`
  + `<fonts count="3">${font()}${font('FFFFFFFF')}${font('FF283D73')}</fonts>`
  + `<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${isi('FF283D73')}${isi('FFF3E3BC')}</fills>`
  + `<borders count="2"><border/><border>${sisi}</border></borders>`
  + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
  // numFmt bawaan Excel: 49 = teks, 3 = #,##0, 0 = General, 14 = tanggal menurut regional pembaca.
  + `<cellXfs count="6">${xf(49, 0, 0)}${xf(0, 1, 2, ' horizontal="center" wrapText="1"')}${xf(0, 2, 3)}${xf(3, 0, 0)}${xf(0, 0, 0)}${xf(14, 0, 0, ' horizontal="center"')}</cellXfs>`
  + '</styleSheet>'

const BERKAS_TETAP: [string, string][] = [
  ['[Content_Types].xml', `${XML}<Types xmlns="${PAKET}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TIPE}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${TIPE}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${TIPE}.styles+xml"/></Types>`],
  ['_rels/.rels', `${XML}<Relationships xmlns="${PAKET}/relationships"><Relationship Id="rId1" Type="${DOK}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
  ['xl/workbook.xml', `${XML}<workbook xmlns="${NS}" xmlns:r="${DOK}"><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>`],
  ['xl/_rels/workbook.xml.rels', `${XML}<Relationships xmlns="${PAKET}/relationships"><Relationship Id="rId1" Type="${DOK}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${DOK}/styles" Target="styles.xml"/></Relationships>`],
  ['xl/styles.xml', STYLES],
]

function escapeXml(teks: string) {
  return teks
    // Karakter kontrol ilegal di XML 1.0 -- satu saja membuat Excel menolak seluruh berkas.
    // oxlint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

/** 0 -> A, 25 -> Z, 26 -> AA. */
export function namaKolom(i: number): string {
  return (i >= 26 ? namaKolom(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26))
}

/** Nomor seri tanggal Excel, atau null bila teksnya bukan tanggal. */
export function seriTanggal(teks: string): number | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(teks)
  const lokal = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(teks)
  if (iso) return Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])) / 86_400_000 + 25_569
  if (lokal) return Date.UTC(Number(lokal[3]), Number(lokal[2]) - 1, Number(lokal[1])) / 86_400_000 + 25_569
  return null
}

function selKosong(ref: string, gaya: number = GAYA.teks) {
  return `<c r="${ref}" s="${gaya}"/>`
}

function selTeks(ref: string, teks: string, gaya: number = GAYA.teks) {
  return `<c r="${ref}" s="${gaya}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(teks)}</t></is></c>`
}

function sel(ref: string, nilai: string | number | null | undefined, tanggal = false) {
  if (nilai === null || nilai === undefined || nilai === '') return selKosong(ref)
  if (typeof nilai === 'number') {
    if (!Number.isFinite(nilai)) return selKosong(ref)
    return `<c r="${ref}" s="${Number.isInteger(nilai) ? GAYA.bulat : GAYA.pecahan}"><v>${nilai}</v></c>`
  }
  const seri = tanggal ? seriTanggal(nilai) : null
  return seri === null ? selTeks(ref, nilai) : `<c r="${ref}" s="${GAYA.tanggal}"><v>${seri}</v></c>`
}

/** Isi sheet1.xml. Diekspor terpisah supaya bisa diuji tanpa membongkar zip. */
export function buatSheetXml<T>(rows: T[], columns: ExportColumn<T>[], grup?: GrupBaris<T>): string {
  const huruf = columns.map((_, i) => namaKolom(i))
  const merge: string[] = []
  const lebar = columns.map((c) => Math.min(c.label.length, 18))
  const barisXml = [
    `<row r="1" ht="32" customHeight="1">${columns.map((c, i) => selTeks(`${huruf[i]}1`, c.label, GAYA.kepala)).join('')}</row>`,
  ]
  let no = 1

  for (const bagian of grup ? potongGrup(rows, grup.kunci) : [{ kunci: '', rows }]) {
    if (grup) {
      no += 1
      // Sel kosong tetap ditulis supaya garis & warna pita menyambung sampai kolom terakhir.
      const pita = huruf.map((h, i) => (i === 0
        ? selTeks(`${h}${no}`, grup.label(bagian.kunci, bagian.rows.length), GAYA.pita)
        : selKosong(`${h}${no}`, GAYA.pita)))
      barisXml.push(`<row r="${no}" ht="22" customHeight="1">${pita.join('')}</row>`)
      if (huruf.length > 1) merge.push(`A${no}:${huruf[huruf.length - 1]}${no}`)
    }

    const spans = columns.map((c) => {
      const kunci = kunciGabung(c)
      return kunci ? hitungRowSpan(bagian.rows, kunci) : null
    })

    bagian.rows.forEach((row, r) => {
      no += 1
      const sels = columns.map((c, i) => {
        const ref = `${huruf[i]}${no}`
        const span = spans[i]?.[r]
        if (span === 0) return selKosong(ref)
        if (span && span > 1) merge.push(`${ref}:${huruf[i]}${no + span - 1}`)
        const nilai = c.value(row)
        lebar[i] = Math.max(lebar[i], c.tanggal ? 11 : String(nilai ?? '').length)
        return sel(ref, nilai, c.tanggal)
      })
      barisXml.push(`<row r="${no}">${sels.join('')}</row>`)
    })
  }

  return `${XML}<worksheet xmlns="${NS}">`
    // Baris judul & kolom identitas pertama ikut beku saat digulir. Pita digabung sepanjang
    // tabel, dan gabungan yang melintasi kolom beku tetap sah di Excel.
    + '<sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>'
    + `<cols>${lebar.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.min(w + 3, 45)}" customWidth="1"/>`).join('')}</cols>`
    + `<sheetData>${barisXml.join('')}</sheetData>`
    + (merge.length > 0 ? `<mergeCells count="${merge.length}">${merge.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '')
    + '</worksheet>'
}

const TABEL_CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(data: Uint8Array) {
  let c = 0xffffffff
  for (let i = 0; i < data.length; i += 1) c = TABEL_CRC[(c ^ data[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** Bungkus berkas menjadi zip, dengan deflate bawaan browser. */
async function zip(berkas: [string, string][]): Promise<Blob> {
  const enc = new TextEncoder()
  const bagian: BlobPart[] = []
  const indeks: BlobPart[] = []
  let posisi = 0
  let ukuranIndeks = 0

  for (const [nama, teks] of berkas) {
    const data = enc.encode(teks)
    const n = enc.encode(nama)
    const padat = await new Response(
      new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw')),
    ).arrayBuffer()
    const crc = crc32(data)

    // Blok yang sama persis di header lokal (offset 4) dan header indeks (offset 6).
    const umum = (v: DataView, o: number) => {
      v.setUint16(o, 20, true) // versi minimum pembaca
      v.setUint16(o + 2, 0x0800, true) // nama berkas UTF-8
      v.setUint16(o + 4, 8, true) // deflate
      v.setUint16(o + 8, 0x21, true) // tanggal 1980-01-01; nol tidak sah
      v.setUint32(o + 10, crc, true)
      v.setUint32(o + 14, padat.byteLength, true)
      v.setUint32(o + 18, data.length, true)
      v.setUint16(o + 22, n.length, true)
    }

    const lokal = new ArrayBuffer(30)
    const vLokal = new DataView(lokal)
    vLokal.setUint32(0, 0x04034b50, true)
    umum(vLokal, 4)
    bagian.push(lokal, n, padat)

    const pusat = new ArrayBuffer(46)
    const vPusat = new DataView(pusat)
    vPusat.setUint32(0, 0x02014b50, true)
    vPusat.setUint16(4, 20, true)
    umum(vPusat, 6)
    vPusat.setUint32(42, posisi, true)
    indeks.push(pusat, n)

    posisi += 30 + n.length + padat.byteLength
    ukuranIndeks += 46 + n.length
  }

  const tutup = new ArrayBuffer(22)
  const vTutup = new DataView(tutup)
  vTutup.setUint32(0, 0x06054b50, true)
  vTutup.setUint16(8, berkas.length, true)
  vTutup.setUint16(10, berkas.length, true)
  vTutup.setUint32(12, ukuranIndeks, true)
  vTutup.setUint32(16, posisi, true)

  return new Blob([...bagian, ...indeks, tutup], { type: `${TIPE}.sheet` })
}

export function buatXlsx<T>(rows: T[], columns: ExportColumn<T>[], grup?: GrupBaris<T>): Promise<Blob> {
  return zip([...BERKAS_TETAP, ['xl/worksheets/sheet1.xml', buatSheetXml(rows, columns, grup)]])
}

/** Unduh data sebagai file .xlsx. Nama file otomatis diberi stempel tanggal. */
export async function downloadXlsx<T>(namaFile: string, rows: T[], columns: ExportColumn<T>[], grup?: GrupBaris<T>) {
  const stamp = new Date().toISOString().slice(0, 10)
  const url = URL.createObjectURL(await buatXlsx(rows, columns, grup))
  const link = document.createElement('a')
  link.href = url
  link.download = `${namaFile}-${stamp}.xlsx`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  // Ditunda: mencabut URL seketika membatalkan unduhan di sebagian browser.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
