<?php

namespace Tests\Feature\PengolahanGabah;

use App\Models\Gudang;
use App\Models\PengolahanGabah;
use App\Models\Role;
use App\Models\User;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Tests\TestCase;

class PengolahanGabahWorkflowTest extends TestCase
{
    use RefreshDatabase;

    private Gudang $gudang;

    private User $makloon;

    private User $gudangUser;

    private User $ubj;

    private User $operasi;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
        $this->gudang = Gudang::create(['kode_gudang' => 'GD-01', 'nama_gudang' => 'Gudang Satu', 'is_active' => true]);
        $this->makloon = $this->buatUser('makloon');
        $this->gudangUser = $this->buatUser('gudang', ['gudang_id' => $this->gudang->id]);
        $this->ubj = $this->buatUser('ub_jastasma');
        $this->operasi = $this->buatUser('operasi');
    }

    public function test_alur_gdg_bergerak_gudang_ke_ubj_lalu_operasi(): void
    {
        $id = $this->actingAs($this->gudangUser)->postJson('/api/pengolahan-gabah', [
            'makloon_user_id' => $this->makloon->id,
            'no_nota_timbang' => 'NT-001',
            'tanggal_terima' => '2026-11-25',
            'hgl_kg' => 7800,
            'jumlah_karung' => 156,
        ])->assertCreated()
            ->assertJsonPath('data.alur', 'GDG')
            ->assertJsonPath('data.current_stage', 'ub_jastasma')
            ->assertJsonPath('data.status', 'menunggu_review')
            ->json('data.id');

        $this->actingAs($this->ubj)->patchJson("/api/pengolahan-gabah/{$id}/lhpk", [
            'no_lhpk' => 'LHPK-001',
            'tanggal_lhpk' => '2026-11-26',
            'kuantum_olah_kg' => 12500,
            'ka1' => 14.2,
        ])->assertOk()
            ->assertJsonPath('data.current_stage', 'operasi')
            ->assertJsonPath('data.status', 'menunggu_review')
            ->assertJsonPath('data.rendemen', 62.4);

        $this->assertDatabaseHas('audit_logs', [
            'pengolahan_gabah_id' => $id,
            'aksi' => 'kirim_pengolahan_gabah',
        ]);
    }

    public function test_alur_ubj_bergerak_ubj_ke_gudang_lalu_operasi(): void
    {
        $id = $this->actingAs($this->ubj)->postJson('/api/pengolahan-gabah', [
            'makloon_user_id' => $this->makloon->id,
            'gudang_id' => $this->gudang->id,
            'no_lhpk' => 'LHPK-002',
            'tanggal_lhpk' => '2026-11-26',
            'kuantum_olah_kg' => 10000,
        ])->assertCreated()
            ->assertJsonPath('data.alur', 'UBJ')
            ->assertJsonPath('data.current_stage', 'gudang')
            ->json('data.id');

        $this->actingAs($this->gudangUser)->patchJson("/api/pengolahan-gabah/{$id}/hgl", [
            'no_nota_timbang' => 'NT-002',
            'tanggal_terima' => '2026-11-27',
            'hgl_kg' => 6500,
        ])->assertOk()
            ->assertJsonPath('data.current_stage', 'operasi')
            ->assertJsonPath('data.rendemen', 65);
    }

    public function test_penolakan_mengembalikan_data_satu_tahap_dan_bisa_dikirim_ulang(): void
    {
        $id = $this->buatGdg();

        $this->actingAs($this->ubj)->postJson("/api/pengolahan-gabah/{$id}/tolak", ['alasan' => 'Periksa kembali nota timbang'])
            ->assertOk()
            ->assertJsonPath('data.current_stage', 'gudang')
            ->assertJsonPath('data.status', 'ditolak');

        $this->actingAs($this->gudangUser)->patchJson("/api/pengolahan-gabah/{$id}/hgl", [
            'no_nota_timbang' => 'NT-001-R',
            'tanggal_terima' => '2026-11-25',
            'hgl_kg' => 8000,
        ])->assertOk()
            ->assertJsonPath('data.current_stage', 'ub_jastasma')
            ->assertJsonPath('data.status', 'menunggu_review');

        $this->actingAs($this->ubj)->patchJson("/api/pengolahan-gabah/{$id}/lhpk", [
            'no_lhpk' => 'LHPK-003',
            'tanggal_lhpk' => '2026-11-26',
            'kuantum_olah_kg' => 10000,
        ])->assertOk()
            ->assertJsonPath('data.current_stage', 'operasi');

        $this->actingAs($this->operasi)->postJson("/api/pengolahan-gabah/{$id}/tolak", ['alasan' => 'Perlu klarifikasi data LHPK'])
            ->assertOk()
            ->assertJsonPath('data.current_stage', 'ub_jastasma')
            ->assertJsonPath('data.status', 'ditolak');

        $this->actingAs($this->ubj)->patchJson("/api/pengolahan-gabah/{$id}/lhpk", [
            'no_lhpk' => 'LHPK-003-R',
            'tanggal_lhpk' => '2026-11-26',
            'kuantum_olah_kg' => 10000,
        ])->assertOk()
            ->assertJsonPath('data.current_stage', 'operasi')
            ->assertJsonPath('data.status', 'menunggu_review');

        $this->assertDatabaseCount('riwayat_penolakan', 2);
    }

    public function test_role_yang_salah_dan_lompatan_tahap_ditolak(): void
    {
        $id = $this->buatGdg();

        $this->actingAs($this->gudangUser)->patchJson("/api/pengolahan-gabah/{$id}/lhpk", [
            'no_lhpk' => 'LHPK-X',
            'tanggal_lhpk' => '2026-11-26',
            'kuantum_olah_kg' => 100,
        ])->assertForbidden();

        $this->actingAs($this->operasi)->patchJson("/api/pengolahan-gabah/{$id}/hgl", [
            'no_nota_timbang' => 'NT-X',
            'tanggal_terima' => '2026-11-25',
            'hgl_kg' => 100,
        ])->assertForbidden();

        $this->actingAs($this->operasi)->postJson("/api/pengolahan-gabah/{$id}/tolak", ['alasan' => 'Belum tahap operasi'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('status');

        $this->actingAs($this->gudangUser)->patchJson("/api/pengolahan-gabah/{$id}/hgl", [
            'no_nota_timbang' => 'NT-REPEAT',
            'tanggal_terima' => '2026-11-25',
            'hgl_kg' => 100,
        ])->assertStatus(422)
            ->assertJsonValidationErrors('status');

        $this->assertDatabaseHas('pengolahan_gabah', [
            'id' => $id,
            'current_stage' => 'ub_jastasma',
            'status' => 'menunggu_review',
        ]);
    }

    public function test_petugas_gudang_hanya_melihat_gudangnya(): void
    {
        $lain = Gudang::create(['kode_gudang' => 'GD-02', 'nama_gudang' => 'Gudang Dua', 'is_active' => true]);
        $pengolahan = PengolahanGabah::create([
            'no_pengolahan' => '00001/11/2026/UBJ',
            'alur' => 'UBJ',
            'current_stage' => 'gudang',
            'status' => 'menunggu_review',
            'makloon_user_id' => $this->makloon->id,
            'gudang_id' => $lain->id,
            'created_by' => $this->ubj->id,
        ]);

        $this->actingAs($this->gudangUser)->getJson('/api/pengolahan-gabah')
            ->assertOk()
            ->assertJsonMissing(['id' => $pengolahan->id]);
    }

    public function test_petugas_gudang_lain_tidak_bisa_mengunggah_foto(): void
    {
        $lain = Gudang::create(['kode_gudang' => 'GD-03', 'nama_gudang' => 'Gudang Tiga', 'is_active' => true]);
        $petugasLain = $this->buatUser('gudang', ['gudang_id' => $lain->id]);
        $id = $this->actingAs($this->ubj)->postJson('/api/pengolahan-gabah', [
            'makloon_user_id' => $this->makloon->id,
            'gudang_id' => $this->gudang->id,
            'no_lhpk' => 'LHPK-SCOPE',
            'tanggal_lhpk' => '2026-11-26',
            'kuantum_olah_kg' => 10000,
        ])->assertCreated()->json('data.id');

        $this->actingAs($petugasLain)->postJson("/api/pengolahan-gabah/{$id}/foto", [
            'jenis_foto' => 'foto_nota_timbang',
            'foto' => UploadedFile::fake()->create('nota.png', 10, 'image/png'),
        ])->assertNotFound();
    }

    public function test_nomor_lhpk_ganda_ditolak_sebelum_transisi(): void
    {
        $payload = [
            'makloon_user_id' => $this->makloon->id,
            'gudang_id' => $this->gudang->id,
            'no_lhpk' => 'LHPK-DUPLIKAT',
            'tanggal_lhpk' => '2026-11-26',
            'kuantum_olah_kg' => 10000,
        ];

        $this->actingAs($this->ubj)->postJson('/api/pengolahan-gabah', $payload)->assertCreated();
        $this->actingAs($this->ubj)->postJson('/api/pengolahan-gabah', $payload)
            ->assertStatus(422)
            ->assertJsonValidationErrors('no_lhpk');
    }

    private function buatGdg(): int
    {
        return $this->actingAs($this->gudangUser)->postJson('/api/pengolahan-gabah', [
            'makloon_user_id' => $this->makloon->id,
            'no_nota_timbang' => 'NT-TEST',
            'tanggal_terima' => '2026-11-25',
            'hgl_kg' => 7800,
        ])->assertCreated()->json('data.id');
    }

    private function buatUser(string $role, array $attributes = []): User
    {
        return User::factory()->create([
            'role_id' => Role::where('nama_role', $role)->value('id'),
            ...$attributes,
        ]);
    }
}
