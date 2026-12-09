<?php

namespace App\Services\PengolahanGabah;

use App\Models\AuditLog;
use App\Models\Gudang;
use App\Models\Mo;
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
    public const DATA = ['gudang' => 'hgl', 'ub_jastasma' => 'lhpk'];

    /** Koleksi foto wajib per jenis data tahap. */
    private const FOTO = ['hgl' => 'foto_nota_timbang', 'lhpk' => 'foto_lhpk'];

    private const RELASI = ['makloon', 'gudang', 'mo', 'hgl.submittedBy', 'lhpk.submittedBy', 'riwayatPenolakan.penolak'];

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

            if ($role === 'pengadaan') {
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

    /** Pengolahan yang boleh digabung ke MO: di tahap Operasi, belum ber-MO, belum selesai. */
    /**
     * Koreksi data terkunci (KF-12): petugas memperbaiki data tahap miliknya (Gudang → HGL,
     * UB Jastasma → LHPK) pada pengolahan yang sudah selesai. Tiap koreksi memakai satu jatah
     * `users.kuota_koreksi` dari Admin; 0 = terkunci sampai Admin mengisi ulang. Data tetap
     * terkunci (locked_at tidak diubah); nilai lama/baru & alasan tercatat di audit log.
     *
     * @return array{0: PengolahanGabah, 1: int} pengolahan terbaru dan sisa jatah
     */
    public function koreksi(PengolahanGabah $pengolahan, User $actor, array $data, string $alasan): array
    {
        $sisa = 0;
        $hasil = $this->dalamKunci($pengolahan, function (PengolahanGabah $terkunci) use ($actor, $data, $alasan, &$sisa) {
            $role = $actor->role->nama_role;
            abort_unless(isset(self::DATA[$role]), 403);
            if ($terkunci->status !== 'selesai') {
                $this->statusTidakSesuai('Koreksi hanya untuk pengolahan yang sudah selesai dan terkunci.');
            }
            $target = $this->dataTahap($terkunci, $role);
            if (! $target?->locked_at) {
                $this->statusTidakSesuai('Data tahap Anda belum terkunci.');
            }

            // Baris user ikut dikunci supaya dua koreksi bersamaan tidak memakai jatah yang sama.
            $petugas = User::query()->lockForUpdate()->findOrFail($actor->id);
            if ($petugas->kuota_koreksi <= 0) {
                throw ValidationException::withMessages(['kuota_koreksi' => ['Jatah koreksi habis. Minta Admin menambah jatah Anda.']]);
            }

            $sebelum = array_intersect_key($target->getAttributes(), $data);
            $target->fill($data);
            $berubah = array_keys($target->getDirty());
            if ($berubah === []) {
                throw ValidationException::withMessages(['alasan' => ['Belum ada isian yang diubah.']]);
            }
            try {
                $target->save();
            } catch (UniqueConstraintViolationException) {
                throw ValidationException::withMessages(['no_lhpk' => ['Nomor LHPK sudah digunakan.']]);
            }
            $petugas->decrement('kuota_koreksi');
            $sisa = $petugas->kuota_koreksi;

            $this->catat($actor, 'koreksi_pengolahan_gabah', $terkunci, [
                'tahap' => $role,
                'jenis_data' => self::DATA[$role],
                'alasan' => $alasan,
                'before' => array_intersect_key($sebelum, array_flip($berubah)),
                'after' => $target->only($berubah),
                'sisa_kuota_koreksi' => $sisa,
            ]);

            return $terkunci->fresh()->load(self::RELASI);
        });

        return [$hasil, $sisa];
    }

    public function kandidatMo(Builder $query, int $makloonId): Builder
    {
        return $query->where('makloon_user_id', $makloonId)
            ->where('current_stage', 'operasi')
            ->whereIn('status', ['menunggu_review', 'ditolak'])
            ->whereNull('mo_id')
            ->whereNull('locked_at');
    }

    /**
     * Operasi menggabungkan beberapa pengolahan (satu Makloon) jadi satu MO berstatus draft.
     * Baris pengolahan dikunci supaya dua MO yang dibuat bersamaan tidak berebut anggota yang sama.
     */
    public function buatMo(User $actor, array $data): Mo
    {
        return DB::transaction(function () use ($actor, $data) {
            $ids = array_values(array_unique($data['pengolahan_gabah_ids']));
            $anggota = PengolahanGabah::query()->whereKey($ids)->lockForUpdate()->get();
            $makloonId = (int) $data['makloon_user_id'];

            if ($anggota->contains(fn (PengolahanGabah $p) => (int) $p->makloon_user_id !== $makloonId)) {
                throw ValidationException::withMessages(['pengolahan_gabah_ids' => ['Semua pengolahan dalam satu MO harus dari Makloon yang sama.']]);
            }
            $kandidat = $this->kandidatMo(PengolahanGabah::query(), $makloonId)->whereKey($ids)->count();
            if ($anggota->count() !== count($ids) || $kandidat !== count($ids)) {
                throw ValidationException::withMessages(['pengolahan_gabah_ids' => ['Hanya pengolahan di tahap Operasi yang belum masuk MO yang bisa digabung.']]);
            }

            try {
                $mo = Mo::create([
                    'no_mo' => $data['no_mo'],
                    'makloon_user_id' => $makloonId,
                    'no_tm_ada' => $data['no_tm_ada'] ?? null,
                    'no_tm_gudang' => $data['no_tm_gudang'] ?? null,
                    'current_stage' => 'operasi',
                    'status' => 'draft',
                    'created_by' => $actor->id,
                ]);
            } catch (UniqueConstraintViolationException) {
                throw ValidationException::withMessages(['no_mo' => ['Nomor MO sudah digunakan.']]);
            }
            PengolahanGabah::query()->whereKey($ids)->update(['mo_id' => $mo->id]);
            AuditLog::create(['mo_id' => $mo->id, 'user_id' => $actor->id, 'aksi' => 'buat_mo', 'detail' => ['no_mo' => $mo->no_mo, 'pengolahan_gabah_ids' => $ids]]);

            return $mo;
        });
    }

    /**
     * Kirim MO ke Pengadaan: data tahap 2 tiap anggota dikunci (sama dengan Operasi menekan
     * Terima) dan semua anggota ikut pindah ke tahap Pengadaan.
     */
    public function kirimMo(Mo $mo, User $actor, array $nomorTm = []): Mo
    {
        return DB::transaction(function () use ($mo, $actor, $nomorTm) {
            $mo = Mo::query()->lockForUpdate()->findOrFail($mo->id);
            if (! in_array($mo->status, ['draft', 'ditolak'], true)) {
                $this->statusTidakSesuai($mo->status === 'dibatalkan' ? 'MO sudah dibatalkan.' : 'MO sudah dikirim ke Pengadaan.');
            }
            // Kirim ulang setelah ditolak boleh sekaligus membetulkan Nomor TM.
            $mo->fill(array_filter($nomorTm, fn ($v) => filled($v)));
            if (! $mo->no_tm_ada || ! $mo->no_tm_gudang) {
                throw ValidationException::withMessages(array_filter([
                    'no_tm_ada' => $mo->no_tm_ada ? null : ['Nomor TM ADA wajib diisi sebelum dikirim.'],
                    'no_tm_gudang' => $mo->no_tm_gudang ? null : ['Nomor TM Gudang wajib diisi sebelum dikirim.'],
                ]));
            }
            $anggota = $mo->anggota()->lockForUpdate()->get();
            if ($anggota->isEmpty()) {
                throw ValidationException::withMessages(['pengolahan_gabah_ids' => ['MO belum punya anggota.']]);
            }

            foreach ($anggota as $pengolahan) {
                $this->kunci($this->dataTahap($pengolahan, self::ALUR[$pengolahan->alur][1]), $actor);
                $pengolahan->update(['current_stage' => 'pengadaan', 'status' => 'menunggu_review']);
            }
            $mo->update(['current_stage' => 'pengadaan', 'status' => 'menunggu_review']);
            AuditLog::create(['mo_id' => $mo->id, 'user_id' => $actor->id, 'aksi' => 'kirim_mo', 'detail' => ['pengolahan_gabah_ids' => $anggota->modelKeys()]]);
            $this->beriNotifikasiMo($mo, $actor, 'pengadaan', 'MO menunggu diperiksa', "MO {$mo->no_mo}: {$anggota->count()} pengolahan menunggu diperiksa");

            return $mo;
        });
    }

    /**
     * Pengadaan mengembalikan MO ke Operasi dengan alasan. MO & anggotanya kembali ke tahap Operasi
     * berstatus ditolak; anggota tetap di MO ini. Operasi lalu mengirim ulang (bila cukup membetulkan
     * Nomor TM) atau membatalkan MO supaya anggotanya bisa ditolak satu per satu ke tahap sebelumnya.
     */
    public function tolakMo(Mo $mo, User $actor, string $alasan): Mo
    {
        return DB::transaction(function () use ($mo, $actor, $alasan) {
            $mo = Mo::query()->lockForUpdate()->findOrFail($mo->id);
            if ($mo->current_stage !== 'pengadaan' || $mo->status !== 'menunggu_review') {
                $this->statusTidakSesuai('MO tidak sedang menunggu diperiksa Pengadaan.');
            }
            $anggota = $mo->anggota()->lockForUpdate()->get();
            foreach ($anggota as $pengolahan) {
                // Baris per anggota supaya halaman pengolahan ikut menampilkan alasan penolakannya.
                RiwayatPenolakan::create([
                    'pengolahan_gabah_id' => $pengolahan->id,
                    'mo_id' => $mo->id,
                    'tahap' => 'pengadaan',
                    'catatan' => $alasan,
                    'ditolak_oleh' => $actor->id,
                    'ditolak_pada' => now(),
                ]);
                $pengolahan->update(['current_stage' => 'operasi', 'status' => 'ditolak']);
            }
            $mo->update(['current_stage' => 'operasi', 'status' => 'ditolak']);
            AuditLog::create(['mo_id' => $mo->id, 'user_id' => $actor->id, 'aksi' => 'tolak_mo', 'detail' => ['alasan' => $alasan]]);
            $this->beriNotifikasiMo($mo, $actor, 'operasi', 'MO dikembalikan Pengadaan', "MO {$mo->no_mo} dikembalikan — {$alasan}");

            return $mo;
        });
    }

    /**
     * Operasi membatalkan MO yang belum dikirim atau dikembalikan Pengadaan. Anggota dilepas dan
     * kembali jadi kandidat MO di tahap Operasi; nomor MO tetap terpakai (tercatat di audit log).
     */
    public function batalkanMo(Mo $mo, User $actor): Mo
    {
        return DB::transaction(function () use ($mo, $actor) {
            $mo = Mo::query()->lockForUpdate()->findOrFail($mo->id);
            if (! in_array($mo->status, ['draft', 'ditolak'], true)) {
                $this->statusTidakSesuai('Hanya MO yang belum dikirim atau dikembalikan Pengadaan yang bisa dibatalkan.');
            }
            $ids = $mo->anggota()->lockForUpdate()->pluck('id')->all();
            PengolahanGabah::query()->whereKey($ids)->update(['mo_id' => null]);
            $mo->update(['status' => 'dibatalkan']);
            AuditLog::create(['mo_id' => $mo->id, 'user_id' => $actor->id, 'aksi' => 'batalkan_mo', 'detail' => ['pengolahan_gabah_ids' => $ids]]);

            return $mo->unsetRelation('anggota');
        });
    }

    /**
     * Pengadaan menyetujui MO dengan Tanggal OUT; Nomor OUT diterbitkan sistem (OUT/2026/00001)
     * kecuali petugas mengisinya manual. Seluruh
     * anggota selesai dan terkunci. Nomor OUT disimpan di MO saja: kolom `no_out` pengolahan unik,
     * jadi anggota membacanya lewat relasi `mo`.
     */
    public function terimaMo(Mo $mo, User $actor, ?string $noOut, string $tanggalOut): Mo
    {
        return DB::transaction(function () use ($mo, $actor, $noOut, $tanggalOut) {
            $mo = Mo::query()->lockForUpdate()->findOrFail($mo->id);
            if ($mo->current_stage !== 'pengadaan' || $mo->status !== 'menunggu_review') {
                $this->statusTidakSesuai('MO tidak sedang menunggu diperiksa Pengadaan.');
            }
            // Nomor diambil setelah status lolos supaya counter tidak terpakai oleh request yang ditolak.
            $noOut ??= $this->nomorOut();
            $anggota = $mo->anggota()->lockForUpdate()->get();
            foreach ($anggota as $pengolahan) {
                foreach (['gudang', 'ub_jastasma'] as $pemilik) {
                    $this->kunci($this->dataTahap($pengolahan, $pemilik), $actor);
                }
                $pengolahan->update(['current_stage' => 'selesai', 'status' => 'selesai', 'locked_at' => now()]);
            }
            try {
                $mo->update(['current_stage' => 'selesai', 'status' => 'selesai', 'no_out' => $noOut, 'tanggal_out' => $tanggalOut]);
            } catch (UniqueConstraintViolationException) {
                throw ValidationException::withMessages(['no_out' => ['Nomor OUT sudah digunakan.']]);
            }
            AuditLog::create(['mo_id' => $mo->id, 'user_id' => $actor->id, 'aksi' => 'terima_mo', 'detail' => ['no_out' => $noOut, 'tanggal_out' => $tanggalOut]]);
            $this->beriNotifikasiMo($mo, $actor, 'operasi', 'MO disetujui Pengadaan', "MO {$mo->no_mo} selesai, Nomor OUT {$noOut}");

            return $mo;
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

    /**
     * Antrean kerja role ini (chip daftar web & mobile): periksa / isi / draft / ditolak.
     * `null` = semua yang sedang giliran role ini. Pasangan SQL dari kerjaan() di bawah;
     * keduanya harus sejalan (dijaga PengolahanKerjaanTest).
     */
    public function filterKerjaan(Builder $query, User $actor, ?string $kerjaan = null): Builder
    {
        $role = $actor->role->nama_role;
        $query->where('current_stage', $role)->whereNull('locked_at');

        if (isset(self::DATA[$role])) {
            // Tahap 2 role ini = alur milik role lain; data tahap 1-nya milik role lain itu.
            $alurKedua = $role === 'gudang' ? 'UBJ' : 'GDG';
            $dataPertama = $role === 'gudang' ? 'lhpk' : 'hgl';
            $dataSendiri = self::DATA[$role];
            $terkunci = fn (Builder $d) => $d->whereNotNull('locked_at');
            $tahapDua = fn (Builder $q) => $q->where('alur', $alurKedua)->where('status', 'menunggu_review');

            return match ($kerjaan) {
                'periksa' => $query->where($tahapDua)->whereDoesntHave($dataPertama, $terkunci),
                'isi' => $query->where($tahapDua)->whereHas($dataPertama, $terkunci)->whereDoesntHave($dataSendiri),
                'draft' => $query->where(fn (Builder $q) => $q->where('status', 'draft')
                    ->orWhere(fn (Builder $q) => $q->where($tahapDua)->whereHas($dataPertama, $terkunci)->whereHas($dataSendiri))),
                'ditolak' => $query->where('status', 'ditolak'),
                default => $query->whereIn('status', ['draft', 'menunggu_review', 'ditolak']),
            };
        }

        return match ([$role, $kerjaan]) {
            ['operasi', 'periksa'], ['operasi', null] => $query->whereNull('mo_id')->whereIn('status', $kerjaan ? ['menunggu_review'] : ['menunggu_review', 'ditolak']),
            ['operasi', 'ditolak'] => $query->whereNull('mo_id')->where('status', 'ditolak'),
            ['pengadaan', 'periksa'], ['pengadaan', null] => $query->where('status', 'menunggu_review'),
            default => $query->whereRaw('1 = 0'),
        };
    }

    /** Kerjaan satu baris untuk badge di daftar; sejalan dengan filterKerjaan(). */
    public function kerjaan(PengolahanGabah $pengolahan, User $actor): ?string
    {
        $role = $actor->role->nama_role;
        if ($pengolahan->current_stage !== $role || $pengolahan->locked_at !== null) {
            return null;
        }
        if (isset(self::DATA[$role])) {
            if ($pengolahan->status === 'draft' || $pengolahan->status === 'ditolak') {
                return $pengolahan->status;
            }
            if ($pengolahan->status !== 'menunggu_review' || $pengolahan->alur !== ($role === 'gudang' ? 'UBJ' : 'GDG')) {
                return null;
            }
            if (! $pengolahan->{$role === 'gudang' ? 'lhpk' : 'hgl'}?->locked_at) {
                return 'periksa';
            }

            return $pengolahan->{self::DATA[$role]} ? 'draft' : 'isi';
        }

        return match (true) {
            $role === 'operasi' && $pengolahan->mo_id === null && $pengolahan->status === 'menunggu_review' => 'periksa',
            $role === 'operasi' && $pengolahan->mo_id === null && $pengolahan->status === 'ditolak' => 'ditolak',
            $role === 'pengadaan' && $pengolahan->status === 'menunggu_review' => 'periksa',
            default => null,
        };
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
            // Operasi meneruskan ke Pengadaan hanya lewat MO (`masuk_mo` = form Gabungkan ke MO),
            // atau mengembalikan ke tahap sebelumnya.
            2 => ['masuk_mo', 'tolak'],
            // Jalur lama: pengolahan yang sempat diteruskan Operasi tanpa MO sebelum review MO ada.
            // Pengolahan baru selalu ber-MO sehingga tertahan oleh cek mo_id di atas.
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
            'mo:id,no_mo,no_out,tanggal_out',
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

    /** Petugas aktif suatu role selain pelaku, penerima notifikasi. */
    private function petugas(string $role, User $actor)
    {
        return User::query()
            ->where('is_active', true)
            ->whereHas('role', fn (Builder $query) => $query->where('nama_role', $role))
            ->where('id', '!=', $actor->id)
            ->get();
    }

    private function beriNotifikasi(PengolahanGabah $pengolahan, User $actor, string $role, string $judul, ?string $alasan = null): void
    {
        foreach ($this->petugas($role, $actor) as $user) {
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

    private function beriNotifikasiMo(Mo $mo, User $actor, string $role, string $judul, string $pesan): void
    {
        foreach ($this->petugas($role, $actor) as $user) {
            Notifikasi::create([
                'user_id' => $user->id,
                'actor_id' => $actor->id,
                'tipe' => 'mo',
                'judul' => $judul,
                'pesan' => $pesan,
                'data' => ['mo_id' => $mo->id],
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
