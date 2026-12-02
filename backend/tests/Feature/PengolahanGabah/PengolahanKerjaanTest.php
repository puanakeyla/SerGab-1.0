<?php

namespace Tests\Feature\PengolahanGabah;

use App\Models\Gudang;
use App\Models\Role;
use App\Models\User;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Chip daftar pengolahan (Perlu dicek / diisi / Draft / Ditolak): angka chip = badge baris. */
class PengolahanKerjaanTest extends TestCase
{
    use RefreshDatabase;

    private Gudang $gudang;

    private User $makloon;

    /** @var array<string, User> */
    private array $u = [];

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('foto-transaksi');
        $this->seed(RoleSeeder::class);
        $this->gudang = Gudang::create(['kode_gudang' => 'GD-01', 'nama_gudang' => 'Gudang Satu', 'is_active' => true]);
        $this->makloon = User::factory()->create(['role_id' => Role::where('nama_role', 'makloon')->value('id'), 'nama_maklon' => 'CV. Bumi Subur']);
        foreach (['gudang', 'ub_jastasma', 'operasi', 'pengadaan'] as $role) {
            $this->u[$role] = User::factory()->create(['role_id' => Role::where('nama_role', $role)->value('id')]);
        }
    }

    public function test_chip_kerjaan_sejalan_dengan_badge_baris(): void
    {
        // Gudang: satu draft baru, satu dikembalikan UB Jastasma.
        $this->baru('gudang');
        $ditolak = $this->kirimHgl($this->baru('gudang'));
        $this->actingAs($this->u['ub_jastasma'])->postJson("/api/pengolahan-gabah/{$ditolak}/tolak", ['alasan' => 'Nota buram'])->assertOk();
        // UB Jastasma: perlu dicek, perlu diisi, dan draft LHPK tersimpan.
        $this->kirimHgl($this->baru('gudang'));
        $isi = $this->kirimHgl($this->baru('gudang'));
        $this->actingAs($this->u['ub_jastasma'])->postJson("/api/pengolahan-gabah/{$isi}/terima")->assertOk();
        $draft = $this->kirimHgl($this->baru('gudang'));
        $this->actingAs($this->u['ub_jastasma'])->postJson("/api/pengolahan-gabah/{$draft}/terima")->assertOk();
        $this->actingAs($this->u['ub_jastasma'])->patchJson("/api/pengolahan-gabah/{$draft}/lhpk", ['aksi' => 'draft', 'no_lhpk' => 'LHPK-D'])->assertOk();

        $this->assertHitung('gudang', ['semua' => 2, 'periksa' => 0, 'isi' => 0, 'draft' => 1, 'ditolak' => 1]);
        $this->assertHitung('ub_jastasma', ['semua' => 3, 'periksa' => 1, 'isi' => 1, 'draft' => 1, 'ditolak' => 0]);
        $this->assertHitung('operasi', ['semua' => 0, 'periksa' => 0, 'isi' => 0, 'draft' => 0, 'ditolak' => 0]);

        // Tanpa "hanya giliran saya" semua baris yang boleh dilihat ikut; cari juga kena nama makloon.
        $this->actingAs($this->u['operasi'])->getJson('/api/pengolahan-gabah')->assertJsonPath('hitung.semua', 5);
        $this->actingAs($this->u['operasi'])->getJson('/api/pengolahan-gabah?q=bumi')->assertJsonPath('hitung.semua', 4);
    }

    /** Tiap chip: jumlahnya sama dengan baris yang dikembalikan, dan badge tiap baris = chip itu. */
    private function assertHitung(string $role, array $harap): void
    {
        $hitung = $this->actingAs($this->u[$role])->getJson('/api/pengolahan-gabah?giliran=1&per_page=100')->assertOk()->json('hitung');
        $this->assertSame($harap, $hitung, "hitung {$role}");
        foreach (['periksa', 'isi', 'draft', 'ditolak'] as $k) {
            $baris = $this->actingAs($this->u[$role])->getJson("/api/pengolahan-gabah?giliran=1&kerjaan={$k}&per_page=100")->json('data.*.kerjaan');
            $this->assertSame(array_fill(0, $harap[$k], $k), $baris, "{$role} chip {$k}");
        }
    }

    private function baru(string $role): int
    {
        return $this->actingAs($this->u[$role])->postJson('/api/pengolahan-gabah', ['gudang_id' => $this->gudang->id])->assertCreated()->json('data.id');
    }

    private function kirimHgl(int $id): int
    {
        $data = ['makloon_user_id' => $this->makloon->id, 'tanggal_terima' => '2026-11-25', 'hgl_kg' => 7800, 'estimasi_gabah_kg' => 20800, 'plat_mobil' => 'B 1 ZY', 'supir' => 'CANDRA'];
        $this->actingAs($this->u['gudang'])->patchJson("/api/pengolahan-gabah/{$id}/hgl", [...$data, 'aksi' => 'draft'])->assertOk();
        $this->actingAs($this->u['gudang'])->post("/api/pengolahan-gabah/{$id}/foto", [
            'jenis_foto' => 'foto_nota_timbang', 'foto' => UploadedFile::fake()->image('foto.jpg'),
        ], ['Accept' => 'application/json'])->assertCreated();
        $this->actingAs($this->u['gudang'])->patchJson("/api/pengolahan-gabah/{$id}/hgl", $data)->assertOk();

        return $id;
    }
}
