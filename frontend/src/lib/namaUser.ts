/**
 * Nama yang ditampilkan untuk seorang user. Mitra makloon dikenal lewat nama perusahaannya
 * (mis. "PT. JAYA MANUNGGAL PANGAN") -- username hanya kredensial login, bukan identitas yang
 * dipakai orang saat bicara soal transaksi. Role lain memang tidak punya nama lain, jadi tetap
 * memakai username.
 */
export function namaTampilan(user: { username: string; nama_maklon?: string | null } | null | undefined): string {
  if (!user) return ''
  return user.nama_maklon?.trim() || user.username
}

// Inisial 2 huruf dari nama makloon, mengabaikan prefix "Makloon" (mis. "Makloon Sinar Jaya" -> "SJ").
export function inisialMakloon(nama: string) {
  const kata = nama.replace(/^makloon\s+/i, '').trim().split(/\s+/).filter(Boolean)
  const dua = (kata[0]?.[0] ?? '') + (kata[1]?.[0] ?? kata[0]?.[1] ?? '')
  return (dua || nama.slice(0, 2)).toUpperCase()
}
