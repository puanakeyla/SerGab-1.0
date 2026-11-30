<?php

namespace Tests\Feature\Admin;

use App\Models\Gudang;
use App\Models\Role;
use App\Models\User;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AdminGudangTest extends TestCase
{
    use RefreshDatabase;

    private function user(string $role): User
    {
        $this->seed(RoleSeeder::class);

        return User::factory()->create(['role_id' => Role::where('nama_role', $role)->value('id')]);
    }

    public function test_admin_tambah_ubah_dan_nonaktifkan_gudang(): void
    {
        Sanctum::actingAs($this->user('admin'));

        $id = $this->postJson('/api/admin/gudang', [
            'kode_gudang' => 'GDG-01',
            'nama_gudang' => 'Campang Raya 2',
            'kabupaten' => 'Bandar Lampung',
            'kapasitas_kg' => 500000,
        ])->assertCreated()->assertJsonPath('data.is_active', true)->json('data.id');

        $this->postJson('/api/admin/gudang', ['kode_gudang' => 'GDG-01', 'nama_gudang' => 'Kembar'])
            ->assertStatus(422)->assertJsonValidationErrors('kode_gudang');

        $this->patchJson("/api/admin/gudang/{$id}", ['nama_gudang' => 'Campang Raya II'])
            ->assertOk()->assertJsonPath('data.nama_gudang', 'Campang Raya II');

        $this->patchJson("/api/admin/gudang/{$id}", ['is_active' => false])->assertOk();

        // Gudang nonaktif tidak lagi muncul sebagai pilihan di Pengolahan Gabah.
        $this->getJson('/api/gudang-options')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/admin/gudang')->assertOk()->assertJsonCount(1, 'data');
        $this->assertDatabaseHas('audit_logs', ['aksi' => 'admin_gudang_update']);
    }

    public function test_kode_gudang_unik_tanpa_peduli_huruf_besar_kecil_dan_formatnya_dibatasi(): void
    {
        Sanctum::actingAs($this->user('admin'));

        $this->postJson('/api/admin/gudang', ['kode_gudang' => ' gd-01 ', 'nama_gudang' => 'Satu'])
            ->assertCreated()->assertJsonPath('data.kode_gudang', 'GD-01');

        $this->postJson('/api/admin/gudang', ['kode_gudang' => 'GD-01', 'nama_gudang' => 'Dua'])
            ->assertStatus(422)->assertJsonValidationErrors('kode_gudang');
        $this->postJson('/api/admin/gudang', ['kode_gudang' => 'GD 02!', 'nama_gudang' => 'Dua'])
            ->assertStatus(422)->assertJsonValidationErrors('kode_gudang');

        // Ubah tanpa mengganti kode tidak bentrok dengan dirinya sendiri.
        $id = Gudang::where('kode_gudang', 'GD-01')->value('id');
        $this->patchJson("/api/admin/gudang/{$id}", ['kode_gudang' => 'gd-01', 'nama_gudang' => 'Satu Baru'])->assertOk();
        $this->getJson("/api/admin/gudang/{$id}")->assertOk()->assertJsonPath('data.nama_gudang', 'Satu Baru');
    }

    public function test_gudang_nonaktif_tidak_bisa_dipakai_pengolahan_baru_dan_bisa_diaktifkan_lagi(): void
    {
        $admin = $this->user('admin');
        $petugas = User::factory()->create(['role_id' => Role::where('nama_role', 'gudang')->value('id')]);
        $gudang = Gudang::create(['kode_gudang' => 'GD-01', 'nama_gudang' => 'Satu', 'is_active' => true]);

        Sanctum::actingAs($admin);
        $this->patchJson("/api/admin/gudang/{$gudang->id}", ['is_active' => false])->assertOk()->assertJsonPath('data.is_active', false);
        $this->getJson('/api/admin/gudang?aktif=0')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/admin/gudang?aktif=1')->assertOk()->assertJsonCount(0, 'data');

        Sanctum::actingAs($petugas);
        $this->postJson('/api/pengolahan-gabah', ['gudang_id' => $gudang->id])->assertStatus(422);

        Sanctum::actingAs($admin);
        $this->patchJson("/api/admin/gudang/{$gudang->id}", ['is_active' => true])->assertOk();

        Sanctum::actingAs($petugas);
        $this->postJson('/api/pengolahan-gabah', ['gudang_id' => $gudang->id])->assertCreated();
    }

    public function test_hapus_hanya_gudang_yang_belum_dipakai(): void
    {
        $admin = $this->user('admin');
        $kosong = Gudang::create(['kode_gudang' => 'GD-01', 'nama_gudang' => 'Kosong', 'is_active' => true]);
        $dipakai = Gudang::create(['kode_gudang' => 'GD-02', 'nama_gudang' => 'Dipakai', 'is_active' => true]);
        Sanctum::actingAs(User::factory()->create(['role_id' => Role::where('nama_role', 'gudang')->value('id')]));
        $this->postJson('/api/pengolahan-gabah', ['gudang_id' => $dipakai->id])->assertCreated();

        Sanctum::actingAs($admin);
        $this->deleteJson("/api/admin/gudang/{$dipakai->id}")->assertStatus(422)->assertJsonValidationErrors('gudang');
        $this->deleteJson("/api/admin/gudang/{$kosong->id}")->assertNoContent();

        $this->assertDatabaseMissing('gudang', ['id' => $kosong->id]);
        $this->assertDatabaseHas('gudang', ['id' => $dipakai->id]);
        $this->assertDatabaseHas('audit_logs', ['aksi' => 'admin_gudang_delete']);
    }

    public function test_selain_admin_tidak_bisa_mengelola_gudang(): void
    {
        Sanctum::actingAs($this->user('gudang'));

        $this->getJson('/api/admin/gudang')->assertForbidden();
        $this->postJson('/api/admin/gudang', ['kode_gudang' => 'X', 'nama_gudang' => 'X'])->assertForbidden();
        $this->assertSame(0, Gudang::count());
    }
}
