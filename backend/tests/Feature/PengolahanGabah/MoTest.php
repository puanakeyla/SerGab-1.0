<?php

namespace Tests\Feature\PengolahanGabah;

use App\Models\Gudang;
use App\Models\Mo;
use App\Models\PengolahanGabah;
use App\Models\Role;
use App\Models\User;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** KF-04: Operasi menggabungkan pengolahan dari Makloon yang sama jadi satu MO. */
class MoTest extends TestCase
{
    use RefreshDatabase;

    private Gudang $gudang;

    private User $makloon;

    private User $gudangUser;

    private User $ubj;

    private User $operasi;

    private User $pengadaan;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('foto-transaksi');
        $this->seed(RoleSeeder::class);
        $this->gudang = Gudang::create(['kode_gudang' => 'GD-01', 'nama_gudang' => 'Gudang Satu', 'is_active' => true]);
        $this->makloon = $this->buatUser('makloon');
        $this->gudangUser = $this->buatUser('gudang');
        $this->ubj = $this->buatUser('ub_jastasma');
        $this->operasi = $this->buatUser('operasi');
        $this->pengadaan = $this->buatUser('pengadaan');
    }

    public function test_gabung_pengolahan_jadi_mo_lalu_kirim_ke_pengadaan(): void
    {
        $a = $this->sampaiOperasi($this->makloon, 'LHPK-A', 12500, 7800);
        $b = $this->sampaiOperasi($this->makloon, 'LHPK-B', 10000, 6000);
        $lain = $this->sampaiOperasi($this->buatUser('makloon'), 'LHPK-C', 9000, 5000);

        $this->actingAs($this->operasi)->getJson("/api/pengolahan-gabah/{$a}")
            ->assertJsonPath('data.aksi_tersedia', ['masuk_mo', 'tolak']);

        // Kandidat hanya pengolahan Makloon yang sama.
        $kandidat = $this->actingAs($this->operasi)->getJson("/api/mo/kandidat?makloon_user_id={$this->makloon->id}")
            ->assertOk()->json('data.*.id');
        $this->assertEqualsCanonicalizing([$a, $b], $kandidat);
        $this->assertNotContains($lain, $kandidat);

        $moId = $this->actingAs($this->operasi)->postJson('/api/mo', [
            'no_mo' => 'MO/001', 'makloon_user_id' => $this->makloon->id,
            'no_tm_ada' => 'TM-ADA-1', 'no_tm_gudang' => 'TM-GDG-1', 'pengolahan_gabah_ids' => [$a, $b],
        ])->assertCreated()
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.no_tm_ada', 'TM-ADA-1')
            ->assertJsonPath('data.no_tm_gudang', 'TM-GDG-1')
            ->assertJsonPath('data.total_kuantum_olah_kg', 22500)
            ->assertJsonPath('data.total_hgl_kg', 13800)
            ->assertJsonCount(2, 'data.anggota')
            ->json('data.id');

        // Anggota MO tidak lagi jadi kandidat MO lain.
        $this->actingAs($this->operasi)->getJson("/api/mo/kandidat?makloon_user_id={$this->makloon->id}")
            ->assertJsonCount(0, 'data');

        $this->actingAs($this->operasi)->postJson("/api/mo/{$moId}/kirim")
            ->assertOk()
            ->assertJsonPath('data.status', 'menunggu_review')
            ->assertJsonPath('data.current_stage', 'pengadaan');

        foreach ([$a, $b] as $id) {
            $p = PengolahanGabah::find($id);
            $this->assertSame([$moId, 'pengadaan', 'menunggu_review'], [$p->mo_id, $p->current_stage, $p->status]);
            $this->assertNotNull($p->lhpk->locked_at, 'Data tahap 2 dikunci saat MO dikirim.');
        }
        $this->assertDatabaseHas('notifikasi', ['user_id' => $this->pengadaan->id, 'tipe' => 'mo']);

        $this->actingAs($this->operasi)->postJson("/api/mo/{$moId}/kirim")
            ->assertStatus(422)->assertJsonValidationErrors('status');
    }

    public function test_pengadaan_menerbitkan_out_untuk_mo(): void
    {
        $a = $this->sampaiOperasi($this->makloon, 'LHPK-A', 12500, 7800);
        $b = $this->sampaiOperasi($this->makloon, 'LHPK-B', 10000, 6000);
        $moId = $this->actingAs($this->operasi)->postJson('/api/mo', [
            'no_mo' => 'MO/001', 'makloon_user_id' => $this->makloon->id,
            'no_tm_ada' => 'TM-ADA-1', 'no_tm_gudang' => 'TM-GDG-1', 'pengolahan_gabah_ids' => [$a, $b],
        ])->json('data.id');
        $out = ['no_out' => 'OUT/001', 'tanggal_out' => '2026-11-27'];

        // Belum dikirim: Pengadaan belum boleh menerbitkan OUT; Operasi tidak boleh sama sekali.
        $this->actingAs($this->pengadaan)->postJson("/api/mo/{$moId}/terima", $out)->assertStatus(422)->assertJsonValidationErrors('status');
        $this->actingAs($this->operasi)->postJson("/api/mo/{$moId}/kirim")->assertOk();
        $this->actingAs($this->operasi)->postJson("/api/mo/{$moId}/terima", $out)->assertForbidden();

        $this->actingAs($this->pengadaan)->getJson("/api/mo/{$moId}")
            ->assertOk()->assertJsonPath('data.anggota.0.gudang', 'Gudang Satu');
        $this->actingAs($this->pengadaan)->postJson("/api/mo/{$moId}/terima", ['no_out' => 'OUT/001'])
            ->assertStatus(422)->assertJsonValidationErrors('tanggal_out');

        $this->actingAs($this->pengadaan)->postJson("/api/mo/{$moId}/terima", $out)
            ->assertOk()
            ->assertJsonPath('data.status', 'selesai')
            ->assertJsonPath('data.no_out', 'OUT/001')
            ->assertJsonPath('data.tanggal_out', '2026-11-27');

        foreach ([$a, $b] as $id) {
            $this->actingAs($this->pengadaan)->getJson("/api/pengolahan-gabah/{$id}")
                ->assertJsonPath('data.status', 'selesai')
                ->assertJsonPath('data.terkunci', true)
                ->assertJsonPath('data.no_out', 'OUT/001')
                ->assertJsonPath('data.no_mo', 'MO/001');
            $this->assertNotNull(PengolahanGabah::find($id)->hgl->locked_at);
        }
        $this->actingAs($this->pengadaan)->postJson("/api/mo/{$moId}/terima", ['no_out' => 'OUT/002', 'tanggal_out' => '2026-11-27'])
            ->assertStatus(422)->assertJsonValidationErrors('status');
    }

    public function test_makloon_berbeda_ditolak(): void
    {
        $a = $this->sampaiOperasi($this->makloon, 'LHPK-A', 12500, 7800);
        $lain = $this->sampaiOperasi($this->buatUser('makloon'), 'LHPK-C', 9000, 5000);

        $this->actingAs($this->operasi)->postJson('/api/mo', [
            'no_mo' => 'MO/001', 'makloon_user_id' => $this->makloon->id, 'pengolahan_gabah_ids' => [$a, $lain],
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['pengolahan_gabah_ids' => 'Semua pengolahan dalam satu MO harus dari Makloon yang sama.']);

        $this->assertSame(0, Mo::count());
        $this->assertNull(PengolahanGabah::find($a)->mo_id);
    }

    public function test_pengolahan_belum_di_operasi_atau_sudah_ber_mo_ditolak(): void
    {
        $a = $this->sampaiOperasi($this->makloon, 'LHPK-A', 12500, 7800);
        $belum = $this->actingAs($this->gudangUser)->postJson('/api/pengolahan-gabah', ['gudang_id' => $this->gudang->id])->json('data.id');
        PengolahanGabah::whereKey($belum)->update(['makloon_user_id' => $this->makloon->id]);

        $this->actingAs($this->operasi)->postJson('/api/mo', [
            'no_mo' => 'MO/001', 'makloon_user_id' => $this->makloon->id, 'pengolahan_gabah_ids' => [$a, $belum],
        ])->assertStatus(422)->assertJsonValidationErrors('pengolahan_gabah_ids');

        $this->actingAs($this->operasi)->postJson('/api/mo', [
            'no_mo' => 'MO/001', 'makloon_user_id' => $this->makloon->id, 'pengolahan_gabah_ids' => [$a],
        ])->assertCreated();
        $this->actingAs($this->operasi)->postJson('/api/mo', [
            'no_mo' => 'MO/002', 'makloon_user_id' => $this->makloon->id, 'pengolahan_gabah_ids' => [$a],
        ])->assertStatus(422)->assertJsonValidationErrors('pengolahan_gabah_ids');
    }

    public function test_nomor_mo_ganda_dan_tm_wajib_saat_kirim(): void
    {
        $a = $this->sampaiOperasi($this->makloon, 'LHPK-A', 12500, 7800);
        $b = $this->sampaiOperasi($this->makloon, 'LHPK-B', 10000, 6000);

        $moId = $this->actingAs($this->operasi)->postJson('/api/mo', [
            'no_mo' => 'MO/001', 'makloon_user_id' => $this->makloon->id, 'pengolahan_gabah_ids' => [$a],
        ])->assertCreated()->json('data.id');

        $this->actingAs($this->operasi)->postJson('/api/mo', [
            'no_mo' => 'MO/001', 'makloon_user_id' => $this->makloon->id, 'pengolahan_gabah_ids' => [$b],
        ])->assertStatus(422)->assertJsonValidationErrors(['no_mo' => 'Nomor MO sudah digunakan.']);

        $this->actingAs($this->operasi)->postJson("/api/mo/{$moId}/kirim")
            ->assertStatus(422)->assertJsonValidationErrors(['no_tm_ada', 'no_tm_gudang']);
        $this->assertSame('operasi', PengolahanGabah::find($a)->current_stage);
    }

    public function test_hanya_operasi_yang_boleh_membuat_mo(): void
    {
        $a = $this->sampaiOperasi($this->makloon, 'LHPK-A', 12500, 7800);
        $body = ['no_mo' => 'MO/001', 'makloon_user_id' => $this->makloon->id, 'pengolahan_gabah_ids' => [$a]];

        foreach ([$this->gudangUser, $this->ubj, $this->pengadaan, $this->makloon] as $user) {
            $this->actingAs($user)->postJson('/api/mo', $body)->assertForbidden();
            $this->actingAs($user)->getJson("/api/mo/kandidat?makloon_user_id={$this->makloon->id}")->assertForbidden();
        }
    }

    public function test_pengadaan_menolak_mo_lalu_operasi_kirim_ulang_dengan_tm_baru(): void
    {
        $a = $this->sampaiOperasi($this->makloon, 'LHPK-A', 12500, 7800);
        $moId = $this->moTerkirim([$a]);

        $this->actingAs($this->operasi)->postJson("/api/mo/{$moId}/tolak", ['alasan' => 'TM ADA salah'])->assertForbidden();
        $this->actingAs($this->pengadaan)->postJson("/api/mo/{$moId}/tolak", ['alasan' => 'x'])
            ->assertStatus(422)->assertJsonValidationErrors('alasan');

        $this->actingAs($this->pengadaan)->postJson("/api/mo/{$moId}/tolak", ['alasan' => 'Nomor TM ADA salah'])
            ->assertOk()
            ->assertJsonPath('data.status', 'ditolak')
            ->assertJsonPath('data.current_stage', 'operasi')
            ->assertJsonPath('data.penolakan_terakhir.catatan', 'Nomor TM ADA salah');
        $p = PengolahanGabah::find($a);
        $this->assertSame([$moId, 'operasi', 'ditolak'], [$p->mo_id, $p->current_stage, $p->status]);
        $this->assertDatabaseHas('riwayat_penolakan', ['pengolahan_gabah_id' => $a, 'mo_id' => $moId, 'tahap' => 'pengadaan']);
        $this->assertDatabaseHas('notifikasi', ['user_id' => $this->operasi->id, 'tipe' => 'mo', 'judul' => 'MO dikembalikan Pengadaan']);

        // Sudah dikembalikan: tidak bisa diterbitkan OUT atau ditolak lagi.
        $this->actingAs($this->pengadaan)->postJson("/api/mo/{$moId}/terima", ['tanggal_out' => '2026-11-27'])->assertStatus(422);
        $this->actingAs($this->pengadaan)->postJson("/api/mo/{$moId}/tolak", ['alasan' => 'Masih salah'])->assertStatus(422);

        $this->actingAs($this->operasi)->postJson("/api/mo/{$moId}/kirim", ['no_tm_ada' => 'TM-ADA-2'])
            ->assertOk()
            ->assertJsonPath('data.status', 'menunggu_review')
            ->assertJsonPath('data.no_tm_ada', 'TM-ADA-2')
            ->assertJsonPath('data.no_tm_gudang', 'TM-GDG-1');
        $this->assertSame('pengadaan', PengolahanGabah::find($a)->current_stage);

        $this->actingAs($this->pengadaan)->postJson("/api/mo/{$moId}/terima", ['tanggal_out' => '2026-11-27'])
            ->assertOk()->assertJsonPath('data.status', 'selesai');
    }

    public function test_operasi_membatalkan_mo_yang_ditolak_dan_anggota_bisa_digabung_lagi(): void
    {
        $a = $this->sampaiOperasi($this->makloon, 'LHPK-A', 12500, 7800);
        $b = $this->sampaiOperasi($this->makloon, 'LHPK-B', 10000, 6000);
        $moId = $this->moTerkirim([$a, $b]);

        // Sedang diperiksa Pengadaan: belum boleh dibatalkan.
        $this->actingAs($this->operasi)->postJson("/api/mo/{$moId}/batal")->assertStatus(422);
        $this->actingAs($this->pengadaan)->postJson("/api/mo/{$moId}/tolak", ['alasan' => 'LHPK-B bukan milik MO ini'])->assertOk();
        $this->actingAs($this->pengadaan)->postJson("/api/mo/{$moId}/batal")->assertForbidden();

        $this->actingAs($this->operasi)->postJson("/api/mo/{$moId}/batal")
            ->assertOk()->assertJsonPath('data.status', 'dibatalkan')->assertJsonCount(0, 'data.anggota');
        $this->assertDatabaseHas('audit_logs', ['mo_id' => $moId, 'aksi' => 'batalkan_mo']);
        $this->actingAs($this->operasi)->postJson("/api/mo/{$moId}/kirim")->assertStatus(422);

        // Anggota lepas: kembali jadi kandidat, dan Operasi bisa menolak LHPK-B ke UB Jastasma.
        $kandidat = $this->actingAs($this->operasi)->getJson("/api/mo/kandidat?makloon_user_id={$this->makloon->id}")->json('data.*.id');
        $this->assertEqualsCanonicalizing([$a, $b], $kandidat);
        $this->actingAs($this->operasi)->getJson("/api/pengolahan-gabah/{$b}")->assertJsonPath('data.aksi_tersedia', ['masuk_mo', 'tolak']);
        $this->actingAs($this->operasi)->postJson("/api/pengolahan-gabah/{$b}/tolak", ['alasan' => 'Nomor LHPK salah ketik'])
            ->assertOk()->assertJsonPath('data.current_stage', 'ub_jastasma');
        $this->assertNull(PengolahanGabah::find($b)->lhpk->locked_at, 'Data LHPK dibuka lagi untuk diperbaiki.');

        $this->moTerkirim([$a], 'MO/002');
    }

    public function test_daftar_mo_untuk_operasi_pengadaan_admin(): void
    {
        $a = $this->sampaiOperasi($this->makloon, 'LHPK-A', 12500, 7800);
        $this->moTerkirim([$a]);

        $this->actingAs($this->pengadaan)->getJson('/api/mo?status=menunggu_review')
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.no_mo', 'MO/001')->assertJsonPath('meta.total', 1);
        $this->actingAs($this->operasi)->getJson('/api/mo?status=selesai')->assertOk()->assertJsonCount(0, 'data');
        $this->actingAs($this->operasi)->getJson('/api/mo?q=MO/0')->assertOk()->assertJsonCount(1, 'data');
        $this->actingAs($this->buatUser('admin'))->getJson('/api/mo')->assertOk();
        foreach ([$this->gudangUser, $this->ubj, $this->makloon] as $user) {
            $this->actingAs($user)->getJson('/api/mo')->assertForbidden();
        }
    }

    private function moTerkirim(array $ids, string $noMo = 'MO/001'): int
    {
        $moId = $this->actingAs($this->operasi)->postJson('/api/mo', [
            'no_mo' => $noMo, 'makloon_user_id' => $this->makloon->id,
            'no_tm_ada' => 'TM-ADA-1', 'no_tm_gudang' => 'TM-GDG-1', 'pengolahan_gabah_ids' => $ids,
        ])->assertCreated()->json('data.id');
        $this->actingAs($this->operasi)->postJson("/api/mo/{$moId}/kirim")->assertOk();

        return $moId;
    }

    /** Alur GDG lewat API seperti klien: draft → foto → kirim, sampai tahap Operasi. */
    private function sampaiOperasi(User $makloon, string $noLhpk, float $olahKg, float $hglKg): int
    {
        $id = $this->actingAs($this->gudangUser)->postJson('/api/pengolahan-gabah', ['gudang_id' => $this->gudang->id])->assertCreated()->json('data.id');
        $this->isiTahap($this->gudangUser, $id, 'hgl', [
            'makloon_user_id' => $makloon->id, 'tanggal_terima' => '2026-11-25', 'hgl_kg' => $hglKg,
            'estimasi_gabah_kg' => 20800, 'plat_mobil' => 'B 1 ZY', 'supir' => 'CANDRA',
        ]);
        $this->actingAs($this->ubj)->postJson("/api/pengolahan-gabah/{$id}/terima")->assertOk();
        $this->isiTahap($this->ubj, $id, 'lhpk', ['no_lhpk' => $noLhpk, 'tanggal_lhpk' => '2026-11-26', 'kuantum_olah_kg' => $olahKg]);

        return $id;
    }

    private function isiTahap(User $user, int $id, string $jenis, array $data): void
    {
        $this->actingAs($user)->patchJson("/api/pengolahan-gabah/{$id}/{$jenis}", [...$data, 'aksi' => 'draft'])->assertOk();
        $this->actingAs($user)->post("/api/pengolahan-gabah/{$id}/foto", [
            'jenis_foto' => $jenis === 'hgl' ? 'foto_nota_timbang' : 'foto_lhpk',
            'foto' => UploadedFile::fake()->image('foto.jpg'),
        ], ['Accept' => 'application/json'])->assertCreated();
        $this->actingAs($user)->patchJson("/api/pengolahan-gabah/{$id}/{$jenis}", $data)->assertOk()->assertJsonPath('data.current_stage', $jenis === 'hgl' ? 'ub_jastasma' : 'operasi');
    }

    private function buatUser(string $role): User
    {
        return User::factory()->create(['role_id' => Role::where('nama_role', $role)->value('id')]);
    }
}
