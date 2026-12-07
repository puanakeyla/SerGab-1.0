<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\PengolahanGabah;
use App\Services\PengolahanGabah\PengolahanStageService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Monitoring Pengolahan Gabah (KF-11), admin saja. `draft` belum dikirim ke tahap mana pun,
 * jadi tidak ikut total/tren; di sebaran tahap ia tetap terlihat sebagai pekerjaan berjalan.
 */
class PengolahanMonitoringController extends Controller
{
    private const STATUS = ['menunggu_review', 'ditolak', 'selesai', 'dibatalkan'];

    public function ringkasan()
    {
        $hitung = PengolahanGabah::query()
            ->whereIn('status', self::STATUS)
            ->groupBy('status')
            ->selectRaw('status, count(*) as jumlah')
            ->pluck('jumlah', 'status');

        $data = collect(self::STATUS)->mapWithKeys(fn ($s) => [$s => (int) ($hitung[$s] ?? 0)]);

        return response()->json(['data' => ['total' => $data->sum()] + $data->all()]);
    }

    /** Satu baris per alur × tahap (termasuk yang 0) supaya grafik tidak bolong. */
    public function sebaranTahap()
    {
        $hitung = PengolahanGabah::query()
            ->whereIn('status', ['draft', 'menunggu_review', 'ditolak'])
            ->select('alur', 'current_stage', DB::raw('count(*) as jumlah'))
            ->groupBy('alur', 'current_stage')
            ->get()
            ->keyBy(fn ($r) => "{$r->alur}.{$r->current_stage}");

        $data = collect(PengolahanStageService::ALUR)->flatMap(fn ($tahap, $alur) => array_map(fn ($stage) => [
            'alur' => $alur,
            'current_stage' => $stage,
            'jumlah' => (int) ($hitung["{$alur}.{$stage}"]->jumlah ?? 0),
        ], $tahap))->values();

        return response()->json(['data' => $data]);
    }

    /**
     * 12 baris (Jan–Des) per tahun berdasarkan tanggal LHPK. Aturan sama dengan kolom
     * olah_rekap & hgl di Neraca Gabah (NeracaGabah::pengolahan): hanya LHPK yang sudah
     * diterima tahap berikutnya (locked_at terisi), jadi draft/belum dicek tidak ikut.
     */
    public function trenBulanan(Request $request)
    {
        $tahun = $request->validate(['tahun' => ['sometimes', 'integer', 'between:2000,2100']])['tahun'] ?? now()->year;

        // ponytail: dikelompokkan per bulan di PHP agar tidak terikat fungsi tanggal MySQL;
        // pindah ke GROUP BY MONTH() kalau satu tahun sudah ratusan ribu baris.
        $baris = DB::table('pengolahan_gabah as p')
            ->join('data_lhpk as l', 'l.pengolahan_gabah_id', '=', 'p.id')
            ->leftJoin('data_hgl as h', 'h.pengolahan_gabah_id', '=', 'p.id')
            ->where('p.status', '<>', 'dibatalkan')
            ->whereNotNull('l.locked_at')
            ->whereYear('l.tanggal_lhpk', $tahun)
            ->get(['l.tanggal_lhpk', 'l.kuantum_olah_kg', 'h.hgl_kg'])
            ->groupBy(fn ($r) => (int) substr($r->tanggal_lhpk, 5, 2));

        $data = collect(range(1, 12))->map(function (int $bulan) use ($baris) {
            $isi = $baris->get($bulan, collect());

            return [
                'bulan' => $bulan,
                'jumlah' => $isi->count(),
                'kuantum_olah_kg' => round((float) $isi->sum('kuantum_olah_kg'), 2),
                'hgl_kg' => round((float) $isi->sum('hgl_kg'), 2),
            ];
        });

        return response()->json(['data' => $data, 'tahun' => (int) $tahun]);
    }
}
