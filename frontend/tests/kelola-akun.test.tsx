// Fitur: Kelola akun + penetapan peran (admin).
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { bukaAplikasi, loginSebagai } from './helpers'
import { apiTiruan, jawab } from './server'

const ROLES = [
  { id: 1, nama_role: 'admin', menu_web: ['Kelola User'], menu_mobile: [] },
  { id: 2, nama_role: 'makloon', menu_web: ['Buat MPP'], menu_mobile: ['Antrean Transaksi'] },
  { id: 3, nama_role: 'gudang', menu_web: ['Pengolahan Gabah'], menu_mobile: ['Pengolahan Gabah'] },
]
const MAKLOON = {
  id: 7, username: 'sinarpadi', role_id: 2, role: { id: 2, nama_role: 'makloon' }, nama_maklon: 'Makloon Sinar Padi',
  kecamatan: 'Natar', kabupaten: 'Lampung Selatan', is_active: true, akses_edit_dibuka_at: null, created_at: '', updated_at: '',
}

test('admin menyaring akun dan menetapkan peran baru lewat kartu peran', async () => {
  loginSebagai('admin')
  jawab('GET /api/admin/roles', { data: ROLES })
  jawab('GET /api/admin/users', { data: [MAKLOON], meta: { current_page: 1, last_page: 1, per_page: 20, total: 1, from: 1, to: 1 }, hitung: { per_role: { admin: 1, makloon: 1 }, nonaktif: 2 } })
  bukaAplikasi('/admin/users')

  expect(await screen.findByText('Makloon Sinar Padi')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /2\s*Nonaktif/ })).toBeInTheDocument()

  await userEvent.selectOptions(screen.getByLabelText('Peran'), 'gudang')
  await waitFor(() => expect(apiTiruan.get).toHaveBeenLastCalledWith('/api/admin/users', { params: { role: 'gudang', status: 'aktif', page: 1, per_page: 20 } }))

  await userEvent.click(screen.getByRole('button', { name: 'Peran' }))
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).getByText('Saat ini')).toBeInTheDocument()
  await userEvent.click(within(dialog).getByRole('radio', { name: /Gudang/ }))
  expect(within(dialog).getByText(/Nama makloon akan dihapus/)).toBeInTheDocument()
  await userEvent.click(within(dialog).getByRole('button', { name: 'Ganti ke Gudang' }))

  await waitFor(() => expect(apiTiruan.patch).toHaveBeenCalledWith('/api/admin/users/7', { role_id: 3, nama_maklon: null }))
})
