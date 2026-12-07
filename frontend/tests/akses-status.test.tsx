// Fitur: Akses Per Peran & Validasi Status -- web.
// (1) Halaman terproteksi hanya terbuka untuk role yang diizinkan backend (`akses.web.halaman`).
// (2) Di detail transaksi, tombol yang muncul ditentukan status data tiap tahap:
//     menunggu_review -> peninjau mendapat Terima/Tolak; diterima -> terkunci; ditolak -> diperbaiki.
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { bukaAplikasi, loginSebagai } from './helpers'
import { apiTiruan, jawab } from './server'

const ID = '00001/11/2026/TJP'
const URL_DETAIL = `/api/transaksi/${encodeURIComponent(ID)}`

function transaksi(patch: Record<string, unknown>) {
  return {
    id_transaksi: ID,
    skema: 'TJP',
    current_stage: 'jemput_pangan',
    status_keseluruhan: 'berjalan',
    created_by: 1,
    created_at: '2026-11-30T08:00:00Z',
    nama_maklon: 'Makloon Sejahtera',
    data_jemput_pangan: null,
    data_makloon_mpp: null,
    data_makloon_terima: null,
    data_makloon_tjp: null,
    data_ub_jastasma: null,
    data_pengadaan: null,
    riwayat_penolakan: [],
    ...patch,
  }
}

const JP_DIKIRIM = { status: 'menunggu_review', supir: 'Budi', kuantum: 1500, locked_at: null }

function bukaDetail(role: Parameters<typeof loginSebagai>[0], t: Record<string, unknown>) {
  loginSebagai(role)
  jawab(`GET ${URL_DETAIL}`, { data: transaksi(t) })
  bukaAplikasi(`/transaksi/${encodeURIComponent(ID)}`)
}

// Judul hero diberi titik dekoratif di belakang nomor transaksi (FormHero).
const tungguHalaman = () => screen.findByRole('heading', { name: `${ID}.` })

describe('Akses halaman per peran', () => {
  test.each([
    ['makloon', '/admin/users'],
    ['makloon', '/monitoring'],
    ['jemput_pangan', '/transaksi/baru-mpp'],
    ['keuangan', '/pengadaan'],
    ['ub_jastasma', '/admin/audit-logs'],
  ] as const)('%s membuka %s: dikembalikan ke dasbor', async (role, path) => {
    loginSebagai(role)
    bukaAplikasi(path)
    expect(await screen.findByText('Total antrean')).toBeInTheDocument()
  })

  test('admin boleh membuka Kelola User', async () => {
    loginSebagai('admin')
    bukaAplikasi('/admin/users')
    expect(await screen.findByRole('heading', { name: /^Kelola Akun/ })).toBeInTheDocument()
  })

  test('role yang diizinkan backend boleh membuka Rekap Data', async () => {
    loginSebagai('ub_jastasma')
    bukaAplikasi('/rekap')
    await waitFor(() => expect(apiTiruan.get).toHaveBeenCalledWith('/api/transaksi/rekap', expect.anything()))
    expect(screen.queryByText('Total antrean')).not.toBeInTheDocument()
  })
})

describe('Validasi status di detail transaksi', () => {
  test('data menunggu_review: peninjau (Makloon) mendapat tombol Tolak dan Terima', async () => {
    bukaDetail('makloon', { current_stage: 'makloon', data_jemput_pangan: JP_DIKIRIM })
    await tungguHalaman()
    expect(screen.getByRole('button', { name: 'Terima & Lanjutkan' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tolak' })).toBeInTheDocument()
  })

  test('data menunggu_review: pengirimnya (Jemput Pangan) tidak bisa mengubah maupun menerima', async () => {
    bukaDetail('jemput_pangan', { current_stage: 'makloon', data_jemput_pangan: JP_DIKIRIM })
    await tungguHalaman()
    expect(screen.queryByRole('button', { name: 'Terima & Lanjutkan' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Kirim ke Makloon' })).not.toBeInTheDocument()
  })

  test('bukan perannya: role lain hanya bisa melihat', async () => {
    bukaDetail('ub_jastasma', { current_stage: 'makloon', data_jemput_pangan: JP_DIKIRIM })
    await tungguHalaman()
    expect(screen.queryByRole('button', { name: 'Terima & Lanjutkan' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Tolak' })).not.toBeInTheDocument()
  })

  test('data diterima: tahap terkunci, Makloon lanjut mengisi tahapnya sendiri', async () => {
    bukaDetail('makloon', { current_stage: 'makloon', data_jemput_pangan: { ...JP_DIKIRIM, status: 'diterima' } })
    await tungguHalaman()
    expect(screen.queryByRole('button', { name: 'Terima & Lanjutkan' })).not.toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Kirim ke UB Jastasma' })).toBeInTheDocument()
  })

  test('data draft/baru: pemilik tahap (Jemput Pangan) mendapat form isian', async () => {
    bukaDetail('jemput_pangan', { current_stage: 'jemput_pangan', data_jemput_pangan: { status: 'draft' } })
    await tungguHalaman()
    expect(await screen.findByRole('button', { name: 'Kirim ke Makloon' })).toBeInTheDocument()
  })

  test('data ditolak: kembali ke pemiliknya untuk diperbaiki, catatan penolakan tampil', async () => {
    bukaDetail('jemput_pangan', {
      current_stage: 'jemput_pangan',
      data_jemput_pangan: { status: 'ditolak', catatan_penolakan: 'Kuantum tidak sesuai nota' },
      riwayat_penolakan: [{ id: 1, tahap: 'jemput_pangan', catatan: 'Kuantum tidak sesuai nota', ditolak_oleh: 2, ditolak_oleh_nama: 'Makloon Sejahtera', ditolak_pada: '2026-11-30T09:00:00Z' }],
    })
    await tungguHalaman()
    expect(await screen.findByRole('button', { name: 'Kirim ke Makloon' })).toBeInTheDocument()
    expect(screen.getAllByText(/Kuantum tidak sesuai nota/).length).toBeGreaterThan(0)
  })

  test('transaksi selesai: tidak ada tombol aksi untuk siapa pun', async () => {
    bukaDetail('makloon', { current_stage: 'keuangan', status_keseluruhan: 'selesai', data_jemput_pangan: { status: 'diterima' } })
    await tungguHalaman()
    expect(screen.queryByRole('button', { name: 'Terima & Lanjutkan' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Kirim ke/ })).not.toBeInTheDocument()
  })
})

describe('Terima & Tolak', () => {
  const siapkanReview = async () => {
    bukaDetail('makloon', { current_stage: 'makloon', data_jemput_pangan: JP_DIKIRIM })
    await tungguHalaman()
    return userEvent.setup()
  }

  test('Terima: wajib konfirmasi dulu, baru dikirim ke server', async () => {
    const user = await siapkanReview()
    await user.click(screen.getByRole('button', { name: 'Terima & Lanjutkan' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Terima data tahap ini?')).toBeInTheDocument()
    expect(apiTiruan.post).not.toHaveBeenCalledWith(`${URL_DETAIL}/terima`)

    await user.click(within(dialog).getByRole('button', { name: 'Terima & Lanjutkan' }))
    await waitFor(() => expect(apiTiruan.post).toHaveBeenCalledWith(`${URL_DETAIL}/terima`))
  })

  test('Tolak: tombol Kirim Penolakan nonaktif sampai catatan diisi, catatan ikut terkirim', async () => {
    const user = await siapkanReview()
    await user.click(screen.getByRole('button', { name: 'Tolak' }))

    const dialog = await screen.findByRole('dialog')
    const kirim = within(dialog).getByRole('button', { name: 'Kirim Penolakan' })
    expect(kirim).toBeDisabled()

    await user.type(within(dialog).getByPlaceholderText('Catatan penolakan (wajib diisi)'), 'Foto nota buram')
    expect(kirim).toBeEnabled()
    await user.click(kirim)

    await waitFor(() => expect(apiTiruan.post).toHaveBeenCalledWith(`${URL_DETAIL}/tolak`, { catatan: 'Foto nota buram' }))
  })

  test('Tolak dibatalkan: tidak ada yang dikirim', async () => {
    const user = await siapkanReview()
    await user.click(screen.getByRole('button', { name: 'Tolak' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /Batal/ }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(apiTiruan.post).not.toHaveBeenCalledWith(`${URL_DETAIL}/tolak`, expect.anything())
  })
})
