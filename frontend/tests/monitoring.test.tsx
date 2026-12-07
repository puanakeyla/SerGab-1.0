// Fitur: Halaman Monitoring + grafik (admin). Angka KPI & grafik dihitung dari tiga endpoint monitoring.
import { screen } from '@testing-library/react'
import { bukaAplikasi, loginSebagai } from './helpers'
import { jawab } from './server'

test('admin melihat KPI, sebaran tahap, alur gabah, wilayah, dan makloon teratas', async () => {
  loginSebagai('admin')
  jawab('GET /api/monitoring/sebaran-tahap', {
    data: [
      { skema: 'TJP', stages: [{ stage: 'jemput_pangan', label: 'Jemput Pangan', total: 2 }, { stage: 'ub_jastasma', label: 'UB Jastasma', total: 5 }] },
      { skema: 'MPP', stages: [{ stage: 'makloon', label: 'Makloon', total: 1 }] },
    ],
  })
  jawab('GET /api/monitoring/makloon', {
    data: [{ wilayah: 'Lampung Tengah', total_makloon: 2, makloon: [
      { id: 7, nama_maklon: 'Makloon Sejahtera', kecamatan: 'Kota Gajah', kabupaten: 'Lampung Tengah', is_active: true, transaksi_aktif: { TJP: 3, MPP: 1 } },
      { id: 8, nama_maklon: 'Makloon Sepi', kecamatan: null, kabupaten: 'Lampung Tengah', is_active: true, transaksi_aktif: { TJP: 0, MPP: 0 } },
    ] }],
  })
  jawab('GET /api/monitoring/rekap-makloon', {
    data: [{ makloon_user_id: 7, nama_maklon: 'Makloon Sejahtera', kecamatan: null, kabupaten: 'Lampung Tengah', gabah_diterima: 20000, gabah_sudah_in: 15000, gabah_spp: 10000, olah_selesai: 10000, stok_real: 5000, hgl: 5000 }],
  })

  bukaAplikasi('/monitoring')

  expect(await screen.findByText('Transaksi berjalan')).toBeInTheDocument()
  expect(await screen.findByText('8')).toBeInTheDocument() // 7 TJP + 1 MPP
  expect(screen.getByText('dari 2 makloon terdaftar')).toBeInTheDocument()
  expect(await screen.findByText('50%')).toBeInTheDocument() // rendemen 5000/10000
  expect(screen.getByText('Sebaran tahap saat ini')).toBeInTheDocument()
  expect(screen.getAllByText('UB Jastasma')[0]).toHaveClass('font-bold') // antrean terbanyak disorot
  expect(screen.getByText('10 makloon dengan gabah terbanyak')).toBeInTheDocument()
  expect(screen.getAllByText('Lampung Tengah').length).toBeGreaterThan(0)
})
