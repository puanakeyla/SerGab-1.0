// Fitur: Autentikasi & Dasbor Per Peran (KF-01) -- web.
// Login/logout, halaman terproteksi, navbar dari `user.akses.web.menu`, dan kartu dasbor per role.
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { bukaAplikasi, loginSebagai, userDengan } from './helpers'
import { apiTiruan, galat, jawab } from './server'

const RINGKASAN_ANTREAN = { antrean: { periksa: 2, isi: 1, draft: 4, ditolak: 3, total: 10 } }

describe('Autentikasi', () => {
  test('belum login: membuka /dashboard diarahkan ke halaman login', async () => {
    loginSebagai(null)
    bukaAplikasi('/dashboard')
    expect(await screen.findByRole('heading', { name: 'Masuk ke SerGab Lampung' })).toBeInTheDocument()
  })

  test('login berhasil: ambil CSRF cookie, kirim kredensial, lalu masuk ke dasbor', async () => {
    let sudahLogin = false
    loginSebagai(null)
    jawab('GET /api/me', () => (sudahLogin ? { user: userDengan('jemput_pangan') } : galat(401)))
    jawab('POST /api/login', () => {
      sudahLogin = true
      return { user: userDengan('jemput_pangan') }
    })
    jawab('GET /api/dashboard/ringkasan', { data: RINGKASAN_ANTREAN })
    const user = userEvent.setup()
    bukaAplikasi('/login')

    await user.type(await screen.findByLabelText('Username'), 'jp1')
    await user.type(screen.getByLabelText('Password'), 'rahasia')
    await user.click(screen.getByRole('button', { name: 'Masuk' }))

    expect(await screen.findByText('Total antrean')).toBeInTheDocument()
    expect(apiTiruan.get).toHaveBeenCalledWith('/sanctum/csrf-cookie')
    expect(apiTiruan.post).toHaveBeenCalledWith('/api/login', { username: 'jp1', password: 'rahasia' })
  })

  test('login gagal: pesan galat tampil dan tetap di halaman login', async () => {
    loginSebagai(null)
    jawab('POST /api/login', galat(422, { message: 'Username atau password salah.' }))
    const user = userEvent.setup()
    bukaAplikasi('/login')

    await user.type(await screen.findByLabelText('Username'), 'jp1')
    await user.type(screen.getByLabelText('Password'), 'salah')
    await user.click(screen.getByRole('button', { name: 'Masuk' }))

    expect(await screen.findByText('Username atau password salah.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Masuk ke SerGab Lampung' })).toBeInTheDocument()
  })

  test('logout: memanggil /api/logout lalu kembali ke halaman login', async () => {
    loginSebagai('makloon')
    const user = userEvent.setup()
    bukaAplikasi('/dashboard')

    await user.click(await screen.findByRole('button', { name: 'Keluar' }))

    expect(apiTiruan.post).toHaveBeenCalledWith('/api/logout')
    expect(await screen.findByRole('heading', { name: 'Masuk ke SerGab Lampung' })).toBeInTheDocument()
  })
})

describe('Navbar per peran (dari backend)', () => {
  const menuNavbar = async () => {
    const nav = await screen.findByRole('navigation')
    await within(nav).findByRole('link', { name: 'Rekap Data' })
    return within(nav).getAllByRole('link').map((a) => a.textContent).filter((t) => t)
  }

  test('Makloon: hanya Buat MPP dan Rekap Data', async () => {
    loginSebagai('makloon')
    bukaAplikasi('/dashboard')
    expect(await menuNavbar()).toEqual(['Buat MPP', 'Rekap Data'])
  })

  test('Admin: menu back-office, tanpa menu buat transaksi', async () => {
    loginSebagai('admin')
    bukaAplikasi('/dashboard')
    expect(await menuNavbar()).toEqual(['Kelola User', 'Monitoring', 'Rekap Data', 'Audit Log'])
  })

  test('UB Jastasma: hanya Rekap Data', async () => {
    loginSebagai('ub_jastasma')
    bukaAplikasi('/dashboard')
    expect(await menuNavbar()).toEqual(['Rekap Data'])
  })
})

describe('Dasbor per peran', () => {
  test('role operasional: kartu antrean kerja miliknya', async () => {
    loginSebagai('jemput_pangan')
    jawab('GET /api/dashboard/ringkasan', { data: RINGKASAN_ANTREAN })
    bukaAplikasi('/dashboard')

    // Kartu = elemen terdekat yang memuat label + sub-judulnya (label kartu bisa juga dipakai chip filter).
    const kartu = (label: string, sub: string) =>
      screen.getAllByText(label).map((el) => el.closest('div')!.parentElement!).find((k) => k.textContent!.includes(sub))!
    await waitFor(() => expect(kartu('Total antrean', 'menunggu tindakan Anda')).toHaveTextContent('10'))
    expect(kartu('Perlu dicek', 'terima atau tolak')).toHaveTextContent('2')
    expect(kartu('Ditolak', 'perlu revisi')).toHaveTextContent('3')
    expect(screen.queryByText('Total transaksi')).not.toBeInTheDocument()
  })

  test('admin: kartu rekap seluruh transaksi', async () => {
    loginSebagai('admin')
    jawab('GET /api/dashboard/ringkasan', { data: { ...RINGKASAN_ANTREAN, rekap: { total: 120, perlu_diproses: 30, ditolak: 5, selesai: 85 } } })
    bukaAplikasi('/dashboard')

    expect(await screen.findByText('Total transaksi')).toBeInTheDocument()
    expect(await screen.findByText('120')).toBeInTheDocument()
    expect(screen.getByText('85')).toBeInTheDocument()
    expect(screen.queryByText('Total antrean')).not.toBeInTheDocument()
  })

  test('ringkasan diminta dari server, bukan dihitung di browser', async () => {
    loginSebagai('makloon')
    bukaAplikasi('/dashboard')
    await waitFor(() => expect(apiTiruan.get).toHaveBeenCalledWith('/api/dashboard/ringkasan', { params: {} }))
  })
})
