<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Transaksi;
use App\Models\User;
use App\Services\Transaksi\TransaksiStages;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class MonitoringController extends Controller
{
    public function sebaranTahap(Request $request)
    {
        $counts = Transaksi::query()
            ->select('skema', 'current_stage', DB::raw('count(*) as total'))
            ->where('status_keseluruhan', 'berjalan')
            ->groupBy('skema', 'current_stage')
            ->get()
            ->groupBy('skema');

        $data = collect(['TJP', 'MPP'])->map(function (string $skema) use ($counts) {
            $stageCounts = $counts->get($skema, collect())->keyBy('current_stage');

            return [
                'skema' => $skema,
                'stages' => collect(TransaksiStages::sequence($skema))->map(fn (array $stage) => [
                    'stage' => $stage['role'],
                    'label' => TransaksiStages::label($stage),
                    'total' => (int) ($stageCounts->get($stage['role'])?->total ?? 0),
                ])->values(),
            ];
        })->values();

        return response()->json(['data' => $data]);
    }

    public function makloon(Request $request)
    {
        $activeCounts = DB::query()
            ->fromSub(function ($query) {
                $query->from('transaksi')
                    ->join('data_jemput_pangan', 'data_jemput_pangan.transaksi_id', '=', 'transaksi.id_transaksi')
                    ->where('transaksi.skema', 'TJP')
                    ->where('transaksi.status_keseluruhan', 'berjalan')
                    ->selectRaw('data_jemput_pangan.makloon_user_id as makloon_user_id, transaksi.skema as skema, count(*) as total')
                    ->groupBy('data_jemput_pangan.makloon_user_id', 'transaksi.skema');
            }, 'tjps')
            ->select('makloon_user_id', 'skema', 'total');

        $mppCounts = DB::query()
            ->from('transaksi')
            ->where('skema', 'MPP')
            ->where('status_keseluruhan', 'berjalan')
            ->selectRaw('created_by as makloon_user_id, skema, count(*) as total')
            ->groupBy('created_by', 'skema');

        $counts = DB::query()
            ->fromSub($activeCounts->unionAll($mppCounts), 'makloon_counts')
            ->select('makloon_user_id')
            ->selectRaw("sum(case when skema = 'TJP' then total else 0 end) as tjp_total")
            ->selectRaw("sum(case when skema = 'MPP' then total else 0 end) as mpp_total")
            ->groupBy('makloon_user_id');

        $makloon = User::query()
            ->whereHas('role', fn ($q) => $q->where('nama_role', 'makloon'))
            ->leftJoinSub($counts, 'counts', 'counts.makloon_user_id', '=', 'users.id')
            ->when($request->string('q')->toString(), fn ($q, $search) => $q->where('users.nama_maklon', 'like', "%{$search}%"))
            ->orderBy('users.kabupaten')
            ->orderBy('users.kecamatan')
            ->orderBy('users.nama_maklon')
            ->get([
                'users.id',
                'users.nama_maklon',
                'users.kecamatan',
                'users.kabupaten',
                'users.is_active',
                DB::raw('coalesce(counts.tjp_total, 0) as tjp_total'),
                DB::raw('coalesce(counts.mpp_total, 0) as mpp_total'),
            ]);

        $data = $makloon
            ->groupBy(fn ($item) => $item->kabupaten ?: 'Tanpa wilayah')
            ->map(fn ($items, $wilayah) => [
                'wilayah' => $wilayah,
                'total_makloon' => $items->count(),
                'makloon' => $items->map(fn ($item) => [
                    'id' => $item->id,
                    'nama_maklon' => $item->nama_maklon,
                    'kecamatan' => $item->kecamatan,
                    'kabupaten' => $item->kabupaten,
                    'is_active' => (bool) $item->is_active,
                    'transaksi_aktif' => [
                        'TJP' => (int) $item->tjp_total,
                        'MPP' => (int) $item->mpp_total,
                    ],
                ])->values(),
            ])
            ->values();

        return response()->json(['data' => $data]);
    }

    /** HGL gudang ÷ 51% = taksiran gabah asalnya. */
    private const RENDEMEN_ESTIMASI = 0.51;

    /**
     * Neraca Gabah per Makloon (KF-07). Satu baris per mitra; hanya data yang sudah diterima
     * tahap berikutnya yang dihitung. Penjumlahan di SQL, rumus turunan di barisRekapMakloon().
     */
    public function rekapMakloon()
    {
        $gabah = $this->gabahPerMakloon();
        $olah = $this->pengolahanPerMakloon();

        $ids = $gabah->keys()->merge($olah->keys())->unique();

        $data = User::query()
            ->whereIn('id', $ids)
            ->orderBy('kabupaten')
            ->orderBy('kecamatan')
            ->orderBy('nama_maklon')
            ->get(['id', 'nama_maklon', 'kecamatan', 'kabupaten'])
            ->map(fn (User $u) => self::barisRekapMakloon(
                [
                    'makloon_user_id' => $u->id,
                    'nama_maklon' => $u->nama_maklon,
                    'kecamatan' => $u->kecamatan,
                    'kabupaten' => $u->kabupaten,
                ],
                (array) ($gabah->get($u->id) ?? []),
                (array) ($olah->get($u->id) ?? []),
            ))
            // Mitra tanpa gabah diterima, tanpa LHPK, dan tanpa estimasi hanya mengotori tabel.
            ->reject(fn (array $b) => $b['gabah_diterima'] == 0 && $b['olah_rekap'] == 0 && $b['estimasi_gabah'] == 0)
            ->values();

        return response()->json(['data' => $data]);
    }

    /** Rumus kolom turunan neraca. Dipisah supaya rumusnya hidup di satu tempat. */
    public static function barisRekapMakloon(array $identitas, array $gabah, array $olah): array
    {
        $n = fn (array $src, string $key) => round((float) ($src[$key] ?? 0), 2);
        $persen = fn (float $a, float $b) => $b > 0 ? round($a / $b * 100, 2) : 0.0;

        $diterima = $n($gabah, 'diterima');
        $sudahIn = $n($gabah, 'sudah_in');
        $spp = $n($gabah, 'spp');
        $estimasi = $n($olah, 'estimasi');
        $olahRekap = $n($olah, 'olah_rekap');
        $olahSelesai = $n($olah, 'olah_selesai');
        $hgl = $n($olah, 'hgl');
        $hglOperasi = $n($olah, 'hgl_operasi');

        return $identitas + [
            'gabah_diterima' => $diterima,
            'gabah_sudah_in' => $sudahIn,
            'gabah_belum_in' => round($diterima - $sudahIn, 2),
            'gabah_spp' => $spp,
            'gabah_belum_spp' => round($diterima - $spp, 2),
            'estimasi_gabah' => $estimasi,
            'olah_rekap' => $olahRekap,
            'belum_adm_belum_olah' => round($sudahIn - $olahRekap, 2),
            'stok_pengurang_gudang' => round($sudahIn - $estimasi, 2),
            'olah_selesai' => $olahSelesai,
            'stok_real' => round($sudahIn - $olahSelesai, 2),
            'hgl' => $hgl,
            'broken' => $n($olah, 'broken'),
            'menir' => $n($olah, 'menir'),
            'katul' => $n($olah, 'katul'),
            'reject' => $n($olah, 'reject'),
            'rendemen' => $persen($hgl, $olahSelesai),
            'hgl_operasi' => $hglOperasi,
            'hgl_belum_adm' => round($hglOperasi - $hgl, 2),
            'persentase_olah' => $persen($olahSelesai, $sudahIn),
        ];
    }

    /**
     * Kuantum bongkar yang sudah diterima, per makloon: TJP dari data_makloon_tjp (makloon
     * tujuan di data_jemput_pangan), MPP dari data_makloon_terima (makloon = pembuat transaksi).
     * Status IN/SPP dicek lewat EXISTS, bukan JOIN, supaya baris PO lama yang dibatalkan tidak
     * menggandakan kuantum.
     */
    private function gabahPerMakloon()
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
    private function pengolahanPerMakloon()
    {
        $lhpk = 'l.locked_at IS NOT NULL';
        $selesai = "p.status = 'selesai' AND mo.no_out IS NOT NULL";
        $sumJika = fn (string $syarat, string $kolom) => "COALESCE(SUM(CASE WHEN $syarat THEN COALESCE($kolom, 0) ELSE 0 END), 0)";

        return DB::table('pengolahan_gabah as p')
            ->leftJoin('data_hgl as h', 'h.pengolahan_gabah_id', '=', 'p.id')
            ->leftJoin('data_lhpk as l', 'l.pengolahan_gabah_id', '=', 'p.id')
            ->leftJoin('mo', 'mo.id', '=', 'p.mo_id')
            ->whereNotNull('p.makloon_user_id')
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
}
