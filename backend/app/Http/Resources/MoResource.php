<?php

namespace App\Http\Resources;

use App\Models\Mo;
use App\Models\PengolahanGabah;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Bentuk objek Mo sesuai kontrak API bagian 2; total dihitung dari anggota, tidak disimpan. */
class MoResource extends JsonResource
{
    /** Dipakai juga MoController::index untuk eager load, supaya daftar tidak N+1. */
    public const RELASI = ['makloon:id,nama_maklon', 'anggota.hgl', 'anggota.lhpk', 'anggota.gudang:id,nama_gudang', 'riwayatPenolakan'];

    public function toArray(Request $request): array
    {
        /** @var Mo $mo */
        $mo = $this->resource->loadMissing(self::RELASI);
        $tolak = $mo->riwayatPenolakan->last();

        return [
            'id' => $mo->id,
            'no_mo' => $mo->no_mo,
            'makloon' => $mo->makloon ? ['id' => $mo->makloon->id, 'nama_maklon' => $mo->makloon->nama_maklon] : null,
            'no_tm_ada' => $mo->no_tm_ada,
            'no_tm_gudang' => $mo->no_tm_gudang,
            'current_stage' => $mo->current_stage,
            'status' => $mo->status,
            'total_kuantum_olah_kg' => round($mo->anggota->sum(fn (PengolahanGabah $p) => (float) $p->lhpk?->kuantum_olah_kg), 2),
            'total_hgl_kg' => round($mo->anggota->sum(fn (PengolahanGabah $p) => (float) $p->hgl?->hgl_kg), 2),
            'no_out' => $mo->no_out,
            'tanggal_out' => $mo->tanggal_out?->toDateString(),
            'penolakan_terakhir' => $tolak ? ['catatan' => $tolak->catatan, 'ditolak_pada' => $tolak->ditolak_pada] : null,
            'anggota' => $mo->anggota->map(fn (PengolahanGabah $p) => [
                'id' => $p->id,
                'no_pengolahan' => $p->no_pengolahan,
                'alur' => $p->alur,
                'no_lhpk' => $p->lhpk?->no_lhpk,
                'gudang' => $p->gudang?->nama_gudang,
                'kuantum_olah_kg' => $p->lhpk?->kuantum_olah_kg,
                'hgl_kg' => $p->hgl?->hgl_kg,
            ])->values(),
            'created_at' => $mo->created_at,
        ];
    }
}
