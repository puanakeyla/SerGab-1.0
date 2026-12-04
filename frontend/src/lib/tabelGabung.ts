/** Pengelompokan baris berurutan (pita judul) dan penggabungan sel, dipakai layar & ekspor. */

export type GrupBaris<T> = {
  kunci: (row: T) => string
  /** Teks pita. `jumlah` = banyaknya baris grup itu yang sedang ditampilkan/diekspor. */
  label: (kunci: string, jumlah: number) => string
}

type KolomGabung<T> = {
  value: (row: T) => string | number | null | undefined
  tanggal?: boolean
  mergeKey?: (row: T) => string | null
}

/**
 * Kunci gabung satu kolom. Semua kolom tanggal otomatis digabung selama nilainya sama dan
 * barisnya berdampingan; kolom lain hanya bila mengisi `mergeKey`. Sel kosong tidak digabung --
 * "belum diisi" berulang bukan satu fakta yang sama.
 */
export function kunciGabung<T>(kolom: KolomGabung<T>): ((row: T) => string | null) | undefined {
  if (kolom.mergeKey) return kolom.mergeKey
  if (!kolom.tanggal) return undefined
  return (row) => {
    const nilai = kolom.value(row)
    return nilai === null || nilai === undefined || nilai === '' || nilai === '-' ? null : String(nilai)
  }
}

/**
 * Berapa baris yang harus digabung mulai dari tiap indeks. Nilai 0 berarti sel itu
 * sudah tertutup rowSpan baris di atasnya dan tidak boleh dirender sama sekali.
 * Dihitung dari daftar yang SUDAH tersaring, supaya sel gabungan ikut menyusut saat
 * sebagian barisnya terfilter dan tidak meninggalkan rowSpan menggantung.
 *
 * Sel tidak pernah digabung melewati batas grup: di antara keduanya ada baris pita.
 */
export function hitungRowSpan<T>(
  rows: T[],
  mergeKey: (row: T) => string | null,
  kunciGrup?: (row: T) => string,
): number[] {
  const spans = new Array<number>(rows.length).fill(0)
  let i = 0
  while (i < rows.length) {
    const kunci = mergeKey(rows[i])
    if (kunci === null || kunci === '') {
      spans[i] = 1
      i += 1
      continue
    }
    const grup = kunciGrup?.(rows[i])
    let j = i + 1
    while (j < rows.length && mergeKey(rows[j]) === kunci && kunciGrup?.(rows[j]) === grup) j += 1
    spans[i] = j - i
    i = j
  }
  return spans
}

/** Potong baris berurutan menjadi grup-grup. */
export function potongGrup<T>(rows: T[], kunci: (row: T) => string) {
  const hasil: { kunci: string; rows: T[] }[] = []
  for (const row of rows) {
    const k = kunci(row)
    const akhir = hasil[hasil.length - 1]
    if (akhir && akhir.kunci === k) akhir.rows.push(row)
    else hasil.push({ kunci: k, rows: [row] })
  }
  return hasil
}
