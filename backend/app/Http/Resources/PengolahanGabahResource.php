<?php

namespace App\Http\Resources;

use App\Models\DataHgl;
use App\Models\DataLhpk;
use App\Models\PengolahanGabah;
use App\Services\PengolahanGabah\PengolahanStageService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Facades\URL;

class PengolahanGabahResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var PengolahanGabah $pengolahan */
        $pengolahan = $this->resource;
        $hgl = $pengolahan->hgl;
        $lhpk = $pengolahan->lhpk;
        $role = $request->user()->role->nama_role;

        return [
            'id' => $pengolahan->id,
            'no_pengolahan' => $pengolahan->no_pengolahan,
            'alur' => $pengolahan->alur,
            'current_stage' => $pengolahan->current_stage,
            'status' => $pengolahan->status,
            'makloon' => $pengolahan->makloon ? [
                'id' => $pengolahan->makloon->id,
                'nama_maklon' => $pengolahan->makloon->nama_maklon,
            ] : null,
            'gudang' => $pengolahan->gudang ? [
                'id' => $pengolahan->gudang->id,
                'kode_gudang' => $pengolahan->gudang->kode_gudang,
                'nama_gudang' => $pengolahan->gudang->nama_gudang,
            ] : null,
            'mo_id' => $pengolahan->mo_id,
            'terkunci' => $pengolahan->locked_at !== null,
            'no_mo' => $pengolahan->mo?->no_mo,
            // Anggota MO memakai Nomor OUT milik MO-nya (lihat PengolahanStageService::terimaMo).
            'no_out' => $pengolahan->no_out ?? $pengolahan->mo?->no_out,
            'tanggal_out' => ($pengolahan->tanggal_out ?? $pengolahan->mo?->tanggal_out)?->toDateString(),
            'tahapan' => app(PengolahanStageService::class)->tahapan($pengolahan),
            'rendemen' => $hgl?->hgl_kg !== null && (float) $lhpk?->kuantum_olah_kg > 0
                ? round((float) $hgl->hgl_kg / (float) $lhpk->kuantum_olah_kg * 100, 2)
                : null,
            'hgl' => $hgl ? $this->hglData($hgl) : null,
            'lhpk' => $lhpk ? $this->lhpkData($lhpk) : null,
            'penolakan_terakhir' => $pengolahan->riwayatPenolakan->last() ? [
                'tahap' => $pengolahan->riwayatPenolakan->last()->tahap,
                'catatan' => $pengolahan->riwayatPenolakan->last()->catatan,
                'ditolak_oleh' => [
                    'id' => $pengolahan->riwayatPenolakan->last()->penolak?->id,
                    'username' => $pengolahan->riwayatPenolakan->last()->penolak?->username,
                ],
                'ditolak_pada' => $pengolahan->riwayatPenolakan->last()->ditolak_pada,
            ] : null,
            'riwayat_penolakan' => $pengolahan->riwayatPenolakan->map(fn ($r) => [
                'tahap' => $r->tahap,
                'catatan' => $r->catatan,
                'ditolak_oleh' => $r->penolak?->username,
                'ditolak_pada' => $r->ditolak_pada,
            ])->values(),
            'aksi_tersedia' => app(PengolahanStageService::class)->aksiTersedia($pengolahan, $request->user()),
            'kerjaan' => app(PengolahanStageService::class)->kerjaan($pengolahan, $request->user()),
            'created_at' => $pengolahan->created_at,
            'updated_at' => $pengolahan->updated_at,
        ];
    }

    private function hglData(DataHgl $hgl): array
    {
        return [
            'tanggal_terima' => $hgl->tanggal_terima?->toDateString(),
            'hgl_kg' => $hgl->hgl_kg,
            'estimasi_gabah_kg' => $hgl->estimasi_gabah_kg,
            'plat_mobil' => $hgl->plat_mobil,
            'supir' => $hgl->supir,
            'foto' => $this->foto($hgl, 'foto_nota_timbang'),
            'locked_at' => $hgl->locked_at,
            'submitted_by' => $hgl->submittedBy ? ['id' => $hgl->submittedBy->id, 'username' => $hgl->submittedBy->username] : null,
        ];
    }

    private function lhpkData(DataLhpk $lhpk): array
    {
        return [
            'no_lhpk' => $lhpk->no_lhpk,
            'tanggal_lhpk' => $lhpk->tanggal_lhpk?->toDateString(),
            'kuantum_olah_kg' => $lhpk->kuantum_olah_kg,
            'ka1' => $lhpk->ka1,
            'ka2' => $lhpk->ka2,
            'ka3' => $lhpk->ka3,
            'broken_kg' => $lhpk->broken_kg,
            'menir_kg' => $lhpk->menir_kg,
            'katul_kg' => $lhpk->katul_kg,
            'reject_kg' => $lhpk->reject_kg,
            'foto' => $this->foto($lhpk, 'foto_lhpk'),
            'locked_at' => $lhpk->locked_at,
            'submitted_by' => $lhpk->submittedBy ? ['id' => $lhpk->submittedBy->id, 'username' => $lhpk->submittedBy->username] : null,
        ];
    }

    private function foto(DataHgl|DataLhpk $model, string $collection): array
    {
        $media = $model->getFirstMedia($collection);
        if (! $media) {
            return [];
        }

        $url = fn (?string $conversion = null) => URL::temporarySignedRoute('foto.stream', now()->addMinutes(5), array_filter([
            'media' => $media->id,
            'conversion' => $conversion,
        ]));

        return [[
            'jenis' => $collection,
            'url' => $url(),
            'thumb_url' => $url('thumb'),
        ]];
    }
}
