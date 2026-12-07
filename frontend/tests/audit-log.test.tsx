// Fitur: Tabel audit log + penyaringan (admin). Filter dikirim ke server sebagai query param.
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { bukaAplikasi, loginSebagai } from './helpers'
import { apiTiruan, jawab } from './server'

const LOG = {
  id: 1, transaksi_id: null, pengolahan_gabah_id: 9, mo_id: null, user_id: 3, username: 'gudang1', role: 'gudang',
  aksi: 'koreksi_pengolahan_gabah', created_at: '2026-12-01T08:00:00Z',
  detail: { jenis_data: 'hgl', alasan: 'salah ketik kg', before: { hgl_kg: 100 }, after: { hgl_kg: 120 } },
}

test('admin melihat tabel audit log dan filternya dikirim ke server', async () => {
  loginSebagai('admin')
  jawab('GET /api/admin/audit-logs', { data: [LOG], meta: { current_page: 1, last_page: 1, from: 1, to: 1, total: 1 } })
  bukaAplikasi('/admin/audit-logs')

  expect(await screen.findByText('Mengoreksi data HGL yang sudah terkunci (memakai 1 jatah)')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Pengolahan #9' })).toHaveAttribute('href', '/pengolahan-gabah/9')

  await userEvent.click(screen.getByRole('button', { name: '1 perubahan' }))
  expect(screen.getByText('Catatan: salah ketik kg')).toBeInTheDocument()
  expect(screen.getByText('120')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Pengolahan & MO' }))
  await userEvent.selectOptions(screen.getByLabelText('Role pelaku'), 'gudang')
  await waitFor(() => expect(apiTiruan.get).toHaveBeenLastCalledWith('/api/admin/audit-logs', {
    params: { modul: 'pengolahan', role: 'gudang', page: 1, per_page: 20 },
  }))
  expect(screen.getByRole('button', { name: 'Hapus 2 filter' })).toBeInTheDocument()
})
