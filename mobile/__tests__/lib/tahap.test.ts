// Logika alur tahap (lib/tahap.ts): siapa boleh mengisi/memeriksa, dan konversi isian form.
import { aksiUntuk, fieldKosong, kePayload, URUTAN, type Transaksi } from '@/lib/tahap';

const trx = (patch: Partial<Transaksi>): Transaksi => ({
  id_transaksi: '00001/11/2026/TJP',
  skema: 'TJP',
  current_stage: 'jemput_pangan',
  status_keseluruhan: 'berjalan',
  ...patch,
});

describe('aksiUntuk', () => {
  test('TJP baru: Jemput Pangan mengisi, role lain hanya melihat', () => {
    expect(aksiUntuk(trx({}), 'jemput_pangan').mode).toBe('isi');
    expect(aksiUntuk(trx({}), 'makloon').mode).toBe('lihat');
  });

  test('setelah JP mengirim: Makloon memeriksa, JP tidak bisa mengubah', () => {
    const t = trx({ current_stage: 'makloon', data_jemput_pangan: { status: 'menunggu_review' } });
    const a = aksiUntuk(t, 'makloon');
    expect(a.mode).toBe('periksa');
    expect(a.mode === 'periksa' && a.tahap.role).toBe('jemput_pangan');
    expect(aksiUntuk(t, 'jemput_pangan').mode).toBe('lihat');
  });

  test('setelah diterima: Makloon mengisi tahapnya; setelah dikirim jadi lihat', () => {
    const diterima = trx({ current_stage: 'makloon', data_jemput_pangan: { status: 'diterima' } });
    expect(aksiUntuk(diterima, 'makloon').mode).toBe('isi');
    expect(aksiUntuk({ ...diterima, data_makloon_tjp: { status: 'draft' } }, 'makloon').mode).toBe('isi');

    const dikirim = { ...diterima, current_stage: 'ub_jastasma', data_makloon_tjp: { status: 'menunggu_review' as const } };
    expect(aksiUntuk(dikirim, 'makloon').mode).toBe('lihat');
    expect(aksiUntuk(dikirim, 'ub_jastasma').mode).toBe('periksa');
  });

  test('ditolak: kembali ke pengisi untuk diperbaiki', () => {
    const t = trx({ data_jemput_pangan: { status: 'ditolak' } });
    expect(aksiUntuk(t, 'jemput_pangan').mode).toBe('isi');
  });

  test('MPP: Makloon Terima memeriksa Makloon Kirim (aktor sama)', () => {
    const t = trx({ skema: 'MPP', current_stage: 'makloon_terima', data_makloon_mpp: { status: 'menunggu_review' } });
    expect(aksiUntuk(t, 'makloon').mode).toBe('periksa');

    const a = aksiUntuk({ ...t, data_makloon_mpp: { status: 'diterima' } }, 'makloon');
    expect(a.mode === 'isi' && a.tahap.endpoint).toBe('makloon-terima');
  });

  test('Pengadaan memeriksa UB di mobile, pekerjaan PO diarahkan ke web', () => {
    const t = trx({ current_stage: 'pengadaan', data_ub_jastasma: { status: 'menunggu_review' } });
    expect(aksiUntuk(t, 'pengadaan').mode).toBe('periksa');
    expect(aksiUntuk({ ...t, data_ub_jastasma: { status: 'diterima' } }, 'pengadaan').mode).toBe('web');
    expect(aksiUntuk(trx({ current_stage: 'keuangan' }), 'keuangan').mode).toBe('web');
  });

  test('transaksi selesai, tahap tak dikenal, atau admin: lihat saja', () => {
    expect(aksiUntuk(trx({ status_keseluruhan: 'selesai' }), 'jemput_pangan').mode).toBe('lihat');
    expect(aksiUntuk(trx({ current_stage: 'tidak_ada' }), 'jemput_pangan').mode).toBe('lihat');
    expect(aksiUntuk(trx({}), 'admin').mode).toBe('lihat');
  });
});

describe('isian form', () => {
  const jp = URUTAN.TJP[0];
  const ub = URUTAN.TJP[2];

  test('kePayload: koma desimal jadi titik, titik ribuan dibuang, kosong tidak dikirim', () => {
    expect(kePayload(ub, { ka1: '12,5', ka2: '', hampa: 'x' })).toEqual({ ka1: 12.5, hampa: 'x' });
    expect(kePayload(jp, { kuantum: '1.500', makloon_user_id: '7', supir: ' Budi ' })).toEqual({
      supir: 'Budi',
      makloon_user_id: 7,
      kuantum: 1500,
    });
  });

  test('fieldKosong: mendaftar field yang belum diisi (spasi dianggap kosong)', () => {
    expect(fieldKosong(ub, { ka1: '1', ka2: '1', ka3: '1', hampa: '1', butir_hijau: '  ' }).map((x) => x.key)).toEqual(['butir_hijau']);
  });

  test('setiap skema berakhir di Keuangan', () => {
    expect(URUTAN.TJP.at(-1)?.role).toBe('keuangan');
    expect(URUTAN.MPP.at(-1)?.role).toBe('keuangan');
  });
});
