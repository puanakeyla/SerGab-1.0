<?php

namespace App\Services\PengolahanGabah;

use App\Models\AuditLog;
use App\Models\Gudang;
use App\Models\Notifikasi;
use App\Models\PengolahanGabah;
use App\Models\RiwayatPenolakan;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class PengolahanStageService
{
    public const ALUR = [
        'GDG' => ['gudang', 'ub_jastasma', 'operasi'],
        'UBJ' => ['ub_jastasma', 'gudang', 'operasi'],
    ];

    public function buat(User $actor, array $data): PengolahanGabah
    {
        $role = $actor->role->nama_role;
        abort_unless(in_array($role, ['gudang', 'ub_jastasma'], true), 403);

        $makloonValid = User::query()
            ->whereKey($data['makloon_user_id'])
            ->where('is_active', true)
            ->whereHas('role', fn (Builder $q) => $q->where('nama_role', 'makloon'))
            ->exists();
        abort_unless($makloonValid, 422, 'Makloon tidak aktif atau bukan user Makloon.');

        $alur = $role === 'gudang' ? 'GDG' : 'UBJ';
        $gudangId = $role === 'gudang' ? $actor->gudang_id : $data['gudang_id'];
        abort_unless(Gudang::query()->whereKey($gudangId)->where('is_active', true)->exists(), 422, 'Gudang tidak aktif atau tidak ditemukan.');

        return DB::transaction(function () use ($actor, $data, $role, $alur, $gudangId) {
            $pengolahan = PengolahanGabah::create([
                'no_pengolahan' => $this->nomorPengolahan($alur),
                'alur' => $alur,
                'current_stage' => self::ALUR[$alur][1],
                'status' => 'menunggu_review',
                'makloon_user_id' => $data['makloon_user_id'],
                'gudang_id' => $gudangId,
                'created_by' => $actor->id,
            ]);

            $this->simpanDataTahap($pengolahan, $actor, $role, $data);
            $this->catat($actor, 'buat_pengolahan_gabah', $pengolahan, ['alur' => $alur]);
            $this->beriNotifikasi($pengolahan, $actor, self::ALUR[$alur][1], 'Pengolahan baru menunggu tindakan');

            return $pengolahan->load(['makloon', 'gudang', 'hgl.submittedBy', 'lhpk.submittedBy']);
        });
    }

    public function kirimData(PengolahanGabah $pengolahan, User $actor, string $jenis, array $data): PengolahanGabah
    {
        $role = $actor->role->nama_role;
        $expectedRole = $jenis === 'hgl' ? 'gudang' : 'ub_jastasma';
        abort_unless($role === $expectedRole, 403);
        $this->assertGudangScope($pengolahan, $actor);
        if ($pengolahan->mo_id !== null || $pengolahan->locked_at !== null) {
            $this->statusTidakSesuai('Pengolahan sudah masuk MO atau terkunci.');
        }
        if ($pengolahan->current_stage !== $role) {
            $this->statusTidakSesuai('Pengolahan tidak berada di tahap ini.');
        }
        if (! in_array($pengolahan->status, ['menunggu_review', 'ditolak'], true)) {
            $this->statusTidakSesuai('Perpindahan status tidak sesuai alur.');
        }

        $index = array_search($role, self::ALUR[$pengolahan->alur], true);
        if ($index === false || $index > 1) {
            $this->statusTidakSesuai('Tahap tidak dikenal untuk alur ini.');
        }
        $nextStage = self::ALUR[$pengolahan->alur][$index + 1];

        return DB::transaction(function () use ($pengolahan, $actor, $role, $jenis, $data, $nextStage) {
            $this->simpanDataTahap($pengolahan, $actor, $role, $data);
            $pengolahan->update(['current_stage' => $nextStage, 'status' => 'menunggu_review']);
            $this->catat($actor, 'kirim_pengolahan_gabah', $pengolahan, [
                'tahap' => $role,
                'jenis_data' => $jenis,
                'current_stage' => $nextStage,
            ]);
            $this->beriNotifikasi($pengolahan, $actor, $nextStage, 'Pengolahan menunggu tindakan');

            return $pengolahan->fresh()->load(['makloon', 'gudang', 'hgl.submittedBy', 'lhpk.submittedBy']);
        });
    }

    public function tolak(PengolahanGabah $pengolahan, User $actor, string $alasan): PengolahanGabah
    {
        $role = $actor->role->nama_role;
        $this->assertGudangScope($pengolahan, $actor);
        abort_unless(in_array($role, ['gudang', 'ub_jastasma', 'operasi'], true), 403);
        if ($pengolahan->mo_id !== null || $pengolahan->locked_at !== null) {
            $this->statusTidakSesuai('Pengolahan sudah masuk MO atau terkunci.');
        }
        if ($pengolahan->status !== 'menunggu_review' || $pengolahan->current_stage !== $role) {
            $this->statusTidakSesuai('Perpindahan status tidak sesuai alur.');
        }

        $stages = self::ALUR[$pengolahan->alur];
        $index = array_search($role, $stages, true);
        if ($index === false || $index === 0) {
            $this->statusTidakSesuai('Tidak ada tahap sebelumnya untuk ditolak.');
        }
        $target = $stages[$index - 1];

        return DB::transaction(function () use ($pengolahan, $actor, $role, $alasan, $target) {
            RiwayatPenolakan::create([
                'pengolahan_gabah_id' => $pengolahan->id,
                'tahap' => $role,
                'catatan' => $alasan,
                'ditolak_oleh' => $actor->id,
                'ditolak_pada' => now(),
            ]);
            $pengolahan->update(['current_stage' => $target, 'status' => 'ditolak']);
            $this->catat($actor, 'tolak_pengolahan_gabah', $pengolahan, [
                'tahap' => $role,
                'current_stage' => $target,
                'alasan' => $alasan,
            ]);
            $this->beriNotifikasi($pengolahan, $actor, $target, 'Pengolahan ditolak dan perlu diperbaiki', $alasan);

            return $pengolahan->fresh()->load(['makloon', 'gudang', 'hgl.submittedBy', 'lhpk.submittedBy', 'riwayatPenolakan.penolak']);
        });
    }

    public function aksiTersedia(PengolahanGabah $pengolahan, User $actor): array
    {
        $role = $actor->role->nama_role;
        if ($role === 'admin' || ($role === 'gudang' && $actor->gudang_id !== $pengolahan->gudang_id)) {
            return [];
        }

        if ($pengolahan->mo_id !== null || $pengolahan->locked_at !== null) {
            return [];
        }

        if ($pengolahan->current_stage !== $role) {
            return [];
        }

        if ($pengolahan->status === 'ditolak') {
            return match ($role) {
                'gudang' => ['isi_hgl'],
                'ub_jastasma' => ['isi_lhpk'],
                default => [],
            };
        }

        if ($pengolahan->status === 'menunggu_review') {
            if ($role === 'gudang' && $pengolahan->alur === 'UBJ') {
                return ['isi_hgl', 'tolak'];
            }
            if ($role === 'ub_jastasma' && $pengolahan->alur === 'GDG') {
                return ['isi_lhpk', 'tolak'];
            }
            if ($role === 'operasi') {
                return ['tolak'];
            }
        }

        return [];
    }

    public function queryUntuk(User $user): Builder
    {
        $query = PengolahanGabah::query()->with([
            'makloon:id,nama_maklon,username',
            'gudang:id,kode_gudang,nama_gudang',
            'hgl.submittedBy:id,username',
            'lhpk.submittedBy:id,username',
            'riwayatPenolakan.penolak:id,username',
        ]);

        if ($user->role->nama_role === 'gudang') {
            $query->where('gudang_id', $user->gudang_id);
        }

        return $query;
    }

    private function simpanDataTahap(PengolahanGabah $pengolahan, User $actor, string $role, array $data): void
    {
        try {
            if ($role === 'gudang') {
                $pengolahan->hgl()->updateOrCreate(
                    ['pengolahan_gabah_id' => $pengolahan->id],
                    [...$data, 'submitted_by' => $actor->id],
                );

                return;
            }

            $pengolahan->lhpk()->updateOrCreate(
                ['pengolahan_gabah_id' => $pengolahan->id],
                [...$data, 'submitted_by' => $actor->id],
            );
        } catch (UniqueConstraintViolationException $exception) {
            if ($role !== 'ub_jastasma') {
                throw $exception;
            }

            throw ValidationException::withMessages(['no_lhpk' => ['Nomor LHPK sudah digunakan.']]);
        }
    }

    public function assertGudangScope(PengolahanGabah $pengolahan, User $actor): void
    {
        if ($actor->role->nama_role === 'gudang' && (int) $actor->gudang_id !== (int) $pengolahan->gudang_id) {
            abort(404, 'Data tidak ditemukan.');
        }
    }

    private function catat(User $actor, string $aksi, PengolahanGabah $pengolahan, array $detail): void
    {
        AuditLog::create([
            'pengolahan_gabah_id' => $pengolahan->id,
            'user_id' => $actor->id,
            'aksi' => $aksi,
            'detail' => $detail,
        ]);
    }

    private function beriNotifikasi(PengolahanGabah $pengolahan, User $actor, string $role, string $judul, ?string $alasan = null): void
    {
        $users = User::query()
            ->with('role')
            ->where('is_active', true)
            ->whereHas('role', fn (Builder $query) => $query->where('nama_role', $role))
            ->when($role === 'gudang', fn (Builder $query) => $query->where('gudang_id', $pengolahan->gudang_id))
            ->where('id', '!=', $actor->id)
            ->get();

        foreach ($users as $user) {
            Notifikasi::create([
                'user_id' => $user->id,
                'actor_id' => $actor->id,
                'tipe' => 'pengolahan_gabah',
                'judul' => $judul,
                'pesan' => "{$pengolahan->no_pengolahan}: {$judul}".($alasan ? " — {$alasan}" : ''),
                'data' => ['pengolahan_gabah_id' => $pengolahan->id, 'alur' => $pengolahan->alur],
            ]);
        }
    }

    private function nomorPengolahan(string $alur): string
    {
        $bulan = (int) now()->format('m');
        $tahun = (int) now()->format('Y');

        DB::table('nomor_urut_transaksi')->insertOrIgnore([
            'skema' => $alur,
            'tahun' => $tahun,
            'bulan' => $bulan,
            'urut' => 0,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $counter = DB::table('nomor_urut_transaksi')
            ->where('skema', $alur)
            ->where('tahun', $tahun)
            ->where('bulan', $bulan)
            ->lockForUpdate()
            ->first();

        if ((int) $counter->urut === 0) {
            $suffix = sprintf('/%02d/%04d/%s', $bulan, $tahun, $alur);
            $last = PengolahanGabah::where('no_pengolahan', 'like', '%'.$suffix)
                ->orderByDesc('no_pengolahan')
                ->value('no_pengolahan');
            $counter->urut = $last ? (int) substr($last, 0, 5) : 0;
        }

        $counter->urut++;
        DB::table('nomor_urut_transaksi')->where('id', $counter->id)->update([
            'urut' => $counter->urut,
            'updated_at' => now(),
        ]);

        return sprintf('%05d/%02d/%04d/%s', $counter->urut, $bulan, $tahun, $alur);
    }

    private function statusTidakSesuai(string $pesan): never
    {
        throw ValidationException::withMessages(['status' => [$pesan]]);
    }
}
