<?php

namespace App\Services\PengolahanGabah;

use App\Models\AuditLog;
use App\Models\Gudang;
use App\Models\Notifikasi;
use App\Models\PengolahanGabah;
use App\Models\RiwayatPenolakan;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Alur Pengolahan Gabah, pola sama dengan TJP/MPP: tiap tahap memeriksa data tahap
 * sebelumnya lewat Terima (data dikunci) atau Tolak (kembali satu tahap dengan alasan).
 *
 *   GDG: gudang (HGL) → ub_jastasma (LHPK) → operasi → pengadaan → selesai
 *   UBJ: ub_jastasma (LHPK) → gudang (HGL) → operasi → pengadaan → selesai
 *
 * Tahap 2 harus menerima data tahap 1 dulu sebelum mengirim datanya sendiri. Operasi
 * menerima = meneruskan ke Pengadaan. Pengadaan menerima dengan tanggal OUT; Nomor OUT
 * diterbitkan sistem dan seluruh data terkunci.
 */
class PengolahanStageService
{
    public const ALUR = [
        'GDG' => ['gudang', 'ub_jastasma', 'operasi', 'pengadaan'],
        'UBJ' => ['ub_jastasma', 'gudang', 'operasi', 'pengadaan'],
    ];

    /** Relasi data milik role yang menginput. Operasi & Pengadaan hanya memeriksa. */
    private const DATA = ['gudang' => 'hgl', 'ub_jastasma' => 'lhpk'];

    /** Koleksi foto wajib per jenis data tahap. */
    private const FOTO = ['hgl' => 'foto_nota_timbang', 'lhpk' => 'foto_lhpk'];

    private const RELASI = ['makloon', 'gudang', 'hgl.submittedBy', 'lhpk.submittedBy', 'riwayatPenolakan.penolak'];

    /**
     * Pola sama dengan buat transaksi TJP/MPP: pembuat memilih gudang, nomor langsung terbit
     * sebagai `draft` di tahap pertama. Data tahap (termasuk Makloon) diisi di halaman detail.
     */
    public function buat(User $actor, array $data): PengolahanGabah
    {
        $role = $actor->role->nama_role;
        abort_unless(in_array($role, ['gudang', 'ub_jastasma'], true), 403);
        // Gudang dipilih oleh pembuat (Gudang maupun UB Jastasma), bukan dari akun.
        abort_unless(Gudang::query()->whereKey($data['gudang_id'])->where('is_active', true)->exists(), 422, 'Gudang tidak aktif atau tidak ditemukan.');
        $alur = $role === 'gudang' ? 'GDG' : 'UBJ';

        return DB::transaction(function () use ($actor, $data, $alur) {
            $pengolahan = PengolahanGabah::create([
                'no_pengolahan' => $this->nomorPengolahan($alur),
                'alur' => $alur,
                'current_stage' => self::ALUR[$alur][0],
                'status' => 'draft',
                'gudang_id' => $data['gudang_id'],
                'created_by' => $actor->id,
            ]);
            $this->catat($actor, 'buat_pengolahan_gabah', $pengolahan, ['alur' => $alur]);

            return $pengolahan->load(self::RELASI);
        });
    }

    /**
     * Simpan draft isian tahap tanpa pindah tahap (pola "Simpan draft" TJP/MPP). Disimpan di
     * server supaya draft dari web bisa dilanjutkan di mobile dan sebaliknya; foto pun bisa
     * diunggah setelah draft ada. Hanya boleh saat role ini memang sedang giliran mengisi.
     */
    public function simpanDraft(PengolahanGabah $pengolahan, User $actor, string $jenis, array $data): PengolahanGabah
    {
        return $this->dalamKunci($pengolahan, fn (PengolahanGabah $terkunci) => $this->simpanDraftTerkunci($terkunci, $actor, $jenis, $data));
    }

    private function simpanDraftTerkunci(PengolahanGabah $pengolahan, User $actor, string $jenis, array $data): PengolahanGabah
    {
        $role = $actor->role->nama_role;
        abort_unless($role === ($jenis === 'hgl' ? 'gudang' : 'ub_jastasma'), 403);
        $index = $this->posisiAktor($pengolahan, $role);
        if (! in_array('isi_'.$jenis, $this->aksiTersedia($pengolahan, $actor), true)) {
            $this->statusTidakSesuai('Belum giliran Anda mengisi data tahap ini.');
        }
        $makloonId = $data['makloon_user_id'] ?? null;
        unset($data['makloon_user_id']);
        if ($makloonId && $index === 0 && ! $this->makloonAktif($makloonId)) {
            throw ValidationException::withMessages(['makloon_user_id' => ['Pilih Makloon yang aktif.']]);
        }

        return DB::transaction(function () use ($pengolahan, $actor, $role, $jenis, $data, $index, $makloonId) {
            $this->simpanDataTahap($pengolahan, $actor, $role, $data);
            if ($index === 0 && $makloonId) {
                $pengolahan->update(['makloon_user_id' => $makloonId]);
            }
            $this->catat($actor, 'simpan_draft_pengolahan_gabah', $pengolahan, ['tahap' => $role, 'jenis_data' => $jenis]);

            return $pengolahan->fresh()->load(self::RELASI);
        });
    }

    /** Tahap 1 mengirim ulang setelah ditolak, atau tahap 2 mengirim datanya setelah menerima tahap 1. */
    public function kirimData(PengolahanGabah $pengolahan, User $actor, string $jenis, array $data): PengolahanGabah
    {
        return $this->dalamKunci($pengolahan, fn (PengolahanGabah $terkunci) => $this->kirimDataTerkunci($terkunci, $actor, $jenis, $data));
    }

    private function kirimDataTerkunci(PengolahanGabah $pengolahan, User $actor, string $jenis, array $data): PengolahanGabah
    {
        $role = $actor->role->nama_role;
        abort_unless($role === ($jenis === 'hgl' ? 'gudang' : 'ub_jastasma'), 403);
        $index = $this->posisiAktor($pengolahan, $role);
        if (! in_array($pengolahan->status, ['draft', 'menunggu_review', 'ditolak'], true) || $index > 1) {
            $this->statusTidakSesuai('Perpindahan status tidak sesuai alur.');
        }
        // Makloon hanya diisi tahap pertama; tahap 2 tidak boleh mengubahnya.
        $makloonId = $data['makloon_user_id'] ?? null;
        unset($data['makloon_user_id']);
        if ($index === 0) {
            $makloonId ??= $pengolahan->makloon_user_id;
            if (! $makloonId || ! $this->makloonAktif($makloonId)) {
                throw ValidationException::withMessages(['makloon_user_id' => ['Pilih Makloon yang aktif.']]);
            }
        }
        if ($index === 1 && ! $this->dataTahap($pengolahan, self::ALUR[$pengolahan->alur][0])?->locked_at) {
            $this->statusTidakSesuai('Terima data tahap sebelumnya dulu sebelum mengirim data tahap ini.');
        }
        $nextStage = self::ALUR[$pengolahan->alur][$index + 1];

        return DB::transaction(function () use ($pengolahan, $actor, $role, $jenis, $data, $nextStage, $index, $makloonId) {
            $this->simpanDataTahap($pengolahan, $actor, $role, $data);
            // Sama dengan TJP/MPP: dokumen wajib ada sebelum dikirim. Foto diunggah setelah
            // draft tersimpan; bila belum ada, transaksi DB ini dibatalkan.
            $koleksi = self::FOTO[$jenis];
            if (! $this->dataTahap($pengolahan, $role)?->getFirstMedia($koleksi)) {
                throw ValidationException::withMessages(['foto' => [($jenis === 'hgl' ? 'Foto nota timbang' : 'Foto LHPK').' wajib diunggah sebelum dikirim.']]);
            }
            $pengolahan->update([
                'current_stage' => $nextStage,
                'status' => 'menunggu_review',
                ...($index === 0 ? ['makloon_user_id' => $makloonId] : []),
            ]);
            $this->catat($actor, 'kirim_pengolahan_gabah', $pengolahan, [
                'tahap' => $role,
                'jenis_data' => $jenis,
                'current_stage' => $nextStage,
            ]);
            $this->beriNotifikasi($pengolahan, $actor, $nextStage, 'Pengolahan menunggu diperiksa');

            return $pengolahan->fresh()->load(self::RELASI);
        });
    }

    /** Terima data tahap sebelumnya: data dikunci; Operasi meneruskan, Pengadaan menyelesaikan. */
    public function terima(PengolahanGabah $pengolahan, User $actor, ?string $tanggalOut = null): PengolahanGabah
    {
        return $this->dalamKunci($pengolahan, fn (PengolahanGabah $terkunci) => $this->terimaTerkunci($terkunci, $actor, $tanggalOut));
    }

    private function terimaTerkunci(PengolahanGabah $pengolahan, User $actor, ?string $tanggalOut): PengolahanGabah
    {
        $role = $actor->role->nama_role;
        $index = $this->posisiAktor($pengolahan, $role);
        if ($index === 0) {
            $this->statusTidakSesuai('Tidak ada data tahap sebelumnya untuk diterima.');
        }
        if (! in_array('terima', $this->aksiTersedia($pengolahan, $actor), true)) {
            $this->statusTidakSesuai('Data tahap sebelumnya sudah diterima atau belum bisa diperiksa.');
        }
        if ($role === 'pengadaan' && ! $tanggalOut) {
            throw ValidationException::withMessages(['tanggal_out' => ['Tanggal OUT wajib diisi.']]);
        }
        $stages = self::ALUR[$pengolahan->alur];
        $tahapDiperiksa = $stages[$index - 1];

        return DB::transaction(function () use ($pengolahan, $actor, $role, $index, $stages, $tahapDiperiksa, $tanggalOut) {
            $this->kunci($this->dataTahap($pengolahan, $tahapDiperiksa), $actor);

            if ($role === 'operasi') {
                $pengolahan->update(['current_stage' => 'pengadaan', 'status' => 'menunggu_review']);
                $this->beriNotifikasi($pengolahan, $actor, 'pengadaan', 'Pengolahan menunggu diperiksa');
            } elseif ($role === 'pengadaan') {
                foreach (['gudang', 'ub_jastasma'] as $pemilik) {
                    $this->kunci($this->dataTahap($pengolahan, $pemilik), $actor);
                }
                $pengolahan->update([
                    'current_stage' => 'selesai',
                    'status' => 'selesai',
                    'locked_at' => now(),
                    'no_out' => $this->nomorOut(),
                    'tanggal_out' => $tanggalOut,
                ]);
            }

            $this->catat($actor, 'terima_pengolahan_gabah', $pengolahan, [
                'tahap' => $role,
                'tahap_diperiksa' => $tahapDiperiksa,
                'current_stage' => $pengolahan->current_stage,
            ]);
            $this->beriNotifikasi($pengolahan, $actor, $tahapDiperiksa, $role === 'pengadaan'
                ? "Pengolahan selesai, Nomor OUT {$pengolahan->no_out}"
                : 'Data diterima dan dikunci');

            return $pengolahan->fresh()->load(self::RELASI);
        });
    }

    /** Kembalikan ke tahap sebelumnya dengan alasan. Data tahap tujuan dibuka lagi untuk diperbaiki. */
    public function tolak(PengolahanGabah $pengolahan, User $actor, string $alasan): PengolahanGabah
    {
        return $this->dalamKunci($pengolahan, fn (PengolahanGabah $terkunci) => $this->tolakTerkunci($terkunci, $actor, $alasan));
    }

    private function tolakTerkunci(PengolahanGabah $pengolahan, User $actor, string $alasan): PengolahanGabah
    {
        $role = $actor->role->nama_role;
        $index = $this->posisiAktor($pengolahan, $role);
        if (! in_array('tolak', $this->aksiTersedia($pengolahan, $actor), true)) {
            $this->statusTidakSesuai($index === 0 ? 'Tidak ada tahap sebelumnya untuk ditolak.' : 'Data sudah diterima, tidak bisa ditolak lagi.');
        }
        $target = self::ALUR[$pengolahan->alur][$index - 1];

        return DB::transaction(function () use ($pengolahan, $actor, $role, $alasan, $target) {
            RiwayatPenolakan::create([
                'pengolahan_gabah_id' => $pengolahan->id,
                'tahap' => $role,
                'catatan' => $alasan,
                'ditolak_oleh' => $actor->id,
                'ditolak_pada' => now(),
            ]);
            // Operasi bisa menolak data yang sudah ia kunci saat Pengadaan mengembalikannya.
            $this->dataTahap($pengolahan, $target)?->update(['locked_at' => null, 'locked_by' => null]);
            $pengolahan->update(['current_stage' => $target, 'status' => 'ditolak']);
            $this->catat($actor, 'tolak_pengolahan_gabah', $pengolahan, [
                'tahap' => $role,
                'current_stage' => $target,
                'alasan' => $alasan,
            ]);
            $this->beriNotifikasi($pengolahan, $actor, $target, 'Pengolahan ditolak dan perlu diperbaiki', $alasan);

            return $pengolahan->fresh()->load(self::RELASI);
        });
    }

    /**
     * Kunci baris pengolahan selama aksi berjalan, lalu periksa ulang status dari data terbaru.
     * Tanpa ini dua petugas yang menekan Terima/Tolak bersamaan sama-sama lolos pemeriksaan:
     * riwayat & notifikasi tercatat ganda dan Nomor OUT bisa terbit dua kali.
     */
    private function dalamKunci(PengolahanGabah $pengolahan, callable $aksi): PengolahanGabah
    {
        return DB::transaction(fn () => $aksi(PengolahanGabah::query()->lockForUpdate()->findOrFail($pengolahan->id)));
    }

    public function aksiTersedia(PengolahanGabah $pengolahan, User $actor): array
    {
        $role = $actor->role->nama_role;
        if ($pengolahan->mo_id !== null || $pengolahan->locked_at !== null || $pengolahan->current_stage !== $role) {
            return [];
        }

        $stages = self::ALUR[$pengolahan->alur];
        $index = array_search($role, $stages, true);
        $isi = isset(self::DATA[$role]) ? ['isi_'.self::DATA[$role]] : [];

        return match ($index) {
            // Tahap 1 mengisi saat masih draft, atau memperbaiki setelah ditolak.
            0 => in_array($pengolahan->status, ['draft', 'ditolak'], true) ? $isi : [],
            // Tahap 2: periksa data tahap 1 dulu, baru boleh mengisi datanya sendiri.
            1 => $this->dataTahap($pengolahan, $stages[0])?->locked_at
                ? $isi
                : ($pengolahan->status === 'menunggu_review' ? ['terima', 'tolak'] : []),
            // Operasi juga bertindak saat Pengadaan mengembalikan (status ditolak).
            2 => ['terima', 'tolak'],
            3 => $pengolahan->status === 'menunggu_review' ? ['terima', 'tolak'] : [],
            default => [],
        };
    }

    /**
     * Status tiap tahap untuk timeline web & mobile: diterima, menunggu_review (sudah dikirim,
     * belum diperiksa), diproses, ditolak (dikembalikan ke tahap ini), atau belum.
     */
    public function tahapan(PengolahanGabah $pengolahan): array
    {
        $stages = self::ALUR[$pengolahan->alur];
        $aktif = $pengolahan->status === 'selesai' ? count($stages) : array_search($pengolahan->current_stage, $stages, true);

        return array_map(function (string $role, int $i) use ($pengolahan, $aktif) {
            $data = $this->dataTahap($pengolahan, $role);
            $status = match (true) {
                $i > $aktif => 'belum',
                $i === $aktif => $pengolahan->status === 'ditolak' ? 'ditolak' : 'diproses',
                $data !== null && $data->locked_at === null => 'menunggu_review',
                default => 'diterima',
            };

            return ['tahap' => $role, 'status' => $status, 'terkunci_pada' => $data?->locked_at];
        }, $stages, array_keys($stages));
    }

    public function queryUntuk(User $user): Builder
    {
        return PengolahanGabah::query()->with([
            'makloon:id,nama_maklon,username',
            'gudang:id,kode_gudang,nama_gudang',
            'hgl.submittedBy:id,username',
            'lhpk.submittedBy:id,username',
            'riwayatPenolakan.penolak:id,username',
        ]);
    }

    /** Posisi role di alur; 403 bila bukan tahapnya, 422 bila pengolahan tidak di tahap itu. */
    private function posisiAktor(PengolahanGabah $pengolahan, string $role): int
    {
        $index = array_search($role, self::ALUR[$pengolahan->alur], true);
        abort_if($index === false, 403);
        if ($pengolahan->mo_id !== null || $pengolahan->locked_at !== null) {
            $this->statusTidakSesuai('Pengolahan sudah selesai dan terkunci.');
        }
        if ($pengolahan->current_stage !== $role) {
            $this->statusTidakSesuai('Pengolahan tidak berada di tahap ini.');
        }

        return $index;
    }

    private function makloonAktif(int|string $makloonId): bool
    {
        return User::query()
            ->whereKey($makloonId)
            ->where('is_active', true)
            ->whereHas('role', fn (Builder $q) => $q->where('nama_role', 'makloon'))
            ->exists();
    }

    private function dataTahap(PengolahanGabah $pengolahan, string $role): ?Model
    {
        return isset(self::DATA[$role]) ? $pengolahan->{self::DATA[$role]} : null;
    }

    private function kunci(?Model $data, User $actor): void
    {
        if ($data && ! $data->locked_at) {
            $data->update(['locked_at' => now(), 'locked_by' => $actor->id]);
        }
    }

    private function simpanDataTahap(PengolahanGabah $pengolahan, User $actor, string $role, array $data): void
    {
        try {
            $pengolahan->{self::DATA[$role]}()->updateOrCreate(
                ['pengolahan_gabah_id' => $pengolahan->id],
                [...$data, 'submitted_by' => $actor->id],
            );
            $pengolahan->unsetRelation(self::DATA[$role]);
        } catch (UniqueConstraintViolationException $exception) {
            if ($role !== 'ub_jastasma') {
                throw $exception;
            }

            throw ValidationException::withMessages(['no_lhpk' => ['Nomor LHPK sudah digunakan.']]);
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
        $suffix = sprintf('/%02d/%04d/%s', $bulan, $tahun, $alur);
        $urut = $this->urutBerikut($alur, $tahun, $bulan, function () use ($suffix) {
            $last = PengolahanGabah::where('no_pengolahan', 'like', '%'.$suffix)->orderByDesc('no_pengolahan')->value('no_pengolahan');

            return $last ? (int) substr($last, 0, 5) : 0;
        });

        return sprintf('%05d', $urut).$suffix;
    }

    /** Nomor OUT tahunan: OUT/2026/00001. */
    private function nomorOut(): string
    {
        $tahun = (int) now()->format('Y');

        return sprintf('OUT/%04d/%05d', $tahun, $this->urutBerikut('OUT', $tahun, 0));
    }

    /** Counter bersama di nomor_urut_transaksi, dikunci baris supaya aman dari request bersamaan. */
    private function urutBerikut(string $skema, int $tahun, int $bulan, ?callable $awal = null): int
    {
        DB::table('nomor_urut_transaksi')->insertOrIgnore([
            'skema' => $skema,
            'tahun' => $tahun,
            'bulan' => $bulan,
            'urut' => 0,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $counter = DB::table('nomor_urut_transaksi')
            ->where('skema', $skema)
            ->where('tahun', $tahun)
            ->where('bulan', $bulan)
            ->lockForUpdate()
            ->first();

        $urut = ((int) $counter->urut === 0 && $awal ? $awal() : (int) $counter->urut) + 1;
        DB::table('nomor_urut_transaksi')->where('id', $counter->id)->update(['urut' => $urut, 'updated_at' => now()]);

        return $urut;
    }

    private function statusTidakSesuai(string $pesan): never
    {
        throw ValidationException::withMessages(['status' => [$pesan]]);
    }
}
