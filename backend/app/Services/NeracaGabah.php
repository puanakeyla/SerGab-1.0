<?php

namespace App\Services;

use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Agregat gabah per makloon, dipakai bersama oleh Neraca Gabah (MonitoringController) dan
 * plafon Jaminan Makloon. Satu sumber supaya "gabah di tangan" jaminan selalu sama dengan
 * kolom Stok Pengurang Penerimaan Gudang di neraca.
 */
class NeracaGabah
{
    /** HGL gudang ÷ 51% = taksiran gabah asalnya. */
    public const RENDEMEN_ESTIMASI = 0.51;

    /**
     * Kuantum bongkar yang sudah diterima, per makloon: TJP dari data_makloon_tjp (makloon
     * tujuan di data_jemput_pangan), MPP dari data_makloon_terima (makloon = pembuat transaksi).
     * Status IN/SPP dicek lewat EXISTS, bukan JOIN, supaya baris PO lama yang dibatalkan tidak
     * menggandakan kuantum.
     */
    public static function gabah(?int $makloonId = null): Collection
    {
        $tjp = DB::table('data_makloon_tjp as m')
            ->join('data_jemput_pangan as j', 'j.transaksi_id', '=', 'm.transaksi_id')
            ->join('transaksi as t', 't.id_transaksi', '=', 'm.transaksi_id')
            ->where('t.skema', 'TJP')
            ->where('m.status', 'diterima')
            ->selectRaw('j.makloon_user_id as makloon_id, m.transaksi_id, m.kuantum_bongkar as kg');

        $mpp = DB::table('data_makloon_terima as m')
            ->join('transaksi as t', 't.id_transaksi', '=', 'm.transaksi_id')
            ->where('t.skema', 'MPP')
            ->where('m.status', 'diterima')
            ->selectRaw('t.created_by as makloon_id, m.transaksi_id, m.kuantum_bongkar as kg');

        $po = fn (string $syarat) => "EXISTS (SELECT 1 FROM po_detail pd
            JOIN data_pengadaan dp ON dp.id = pd.data_pengadaan_id
            WHERE pd.transaksi_id = g.transaksi_id AND dp.status <> 'dibatalkan' AND $syarat)";

        return DB::query()
            ->fromSub($tjp->unionAll($mpp), 'g')
            ->whereNotNull('g.makloon_id')
            ->when($makloonId, fn ($q) => $q->where('g.makloon_id', $makloonId))
            ->groupBy('g.makloon_id')
            ->selectRaw('g.makloon_id, COALESCE(SUM(g.kg), 0) as diterima')
            ->selectRaw('COALESCE(SUM(CASE WHEN '.$po("pd.no_in IS NOT NULL AND pd.no_in <> ''").' THEN g.kg ELSE 0 END), 0) as sudah_in')
            ->selectRaw('COALESCE(SUM(CASE WHEN '.$po("dp.review_status = 'diterima'").' THEN g.kg ELSE 0 END), 0) as spp')
            ->get()
            ->keyBy('makloon_id');
    }

    /**
     * Agregat alur Pengolahan per makloon. "Diterima" untuk data_hgl/data_lhpk = locked_at
     * terisi (dikunci saat tahap berikutnya menekan Terima). data_hgl & data_lhpk unik per
     * pengolahan, jadi LEFT JOIN tidak menggandakan baris.
     */
    public static function pengolahan(?int $makloonId = null): Collection
    {
        $lhpk = 'l.locked_at IS NOT NULL';
        $selesai = "p.status = 'selesai' AND mo.no_out IS NOT NULL";
        $sumJika = fn (string $syarat, string $kolom) => "COALESCE(SUM(CASE WHEN $syarat THEN COALESCE($kolom, 0) ELSE 0 END), 0)";

        return DB::table('pengolahan_gabah as p')
            ->leftJoin('data_hgl as h', 'h.pengolahan_gabah_id', '=', 'p.id')
            ->leftJoin('data_lhpk as l', 'l.pengolahan_gabah_id', '=', 'p.id')
            ->leftJoin('mo', 'mo.id', '=', 'p.mo_id')
            ->whereNotNull('p.makloon_user_id')
            ->when($makloonId, fn ($q) => $q->where('p.makloon_user_id', $makloonId))
            ->where('p.status', '<>', 'dibatalkan')
            ->groupBy('p.makloon_user_id')
            ->selectRaw('p.makloon_user_id as makloon_id')
            // Dibulatkan per baris dulu baru dijumlah, sesuai kertas kerja aslinya.
            ->selectRaw($sumJika('h.locked_at IS NOT NULL', 'ROUND(h.hgl_kg / '.self::RENDEMEN_ESTIMASI.', 0)').' as estimasi')
            ->selectRaw($sumJika($lhpk, 'l.kuantum_olah_kg').' as olah_rekap')
            ->selectRaw($sumJika($selesai, 'l.kuantum_olah_kg').' as olah_selesai')
            // LHPK tidak menyimpan HGL; HGL pasangannya ada di data_hgl pengolahan yang sama.
            ->selectRaw($sumJika($lhpk, 'h.hgl_kg').' as hgl')
            ->selectRaw($sumJika($lhpk, 'l.broken_kg').' as broken')
            ->selectRaw($sumJika($lhpk, 'l.menir_kg').' as menir')
            ->selectRaw($sumJika($lhpk, 'l.katul_kg').' as katul')
            ->selectRaw($sumJika($lhpk, 'l.reject_kg').' as reject')
            ->selectRaw($sumJika("mo.status = 'selesai'", 'h.hgl_kg').' as hgl_operasi')
            ->get()
            ->keyBy('makloon_id');
    }

    /**
     * Plafon jaminan per makloon: masuk = Gabah Sudah IN, kembali = Estimasi Gabah,
     * di tangan = masuk − kembali (≥ 0), sisa = kapasitas − di tangan (≥ 0).
     */
    public static function pantauan(float $masuk, float $kembali, ?float $kapasitas): array
    {
        $ditangan = max(0, round($masuk - $kembali, 2));

        return [
            'gabah_masuk' => round($masuk, 2),
            'gabah_kembali' => round($kembali, 2),
            'gabah_ditangan' => $ditangan,
            'sisa_dapat_diinput_kg' => $kapasitas === null ? 0 : max(0, round($kapasitas - $ditangan, 2)),
            'melewati_batas' => $kapasitas !== null && $ditangan > $kapasitas,
        ];
    }
}
