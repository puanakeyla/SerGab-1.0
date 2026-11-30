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

    public function test_selain_admin_tidak_bisa_mengelola_gudang(): void
    {
        Sanctum::actingAs($this->user('gudang'));

        $this->getJson('/api/admin/gudang')->assertForbidden();
        $this->postJson('/api/admin/gudang', ['kode_gudang' => 'X', 'nama_gudang' => 'X'])->assertForbidden();
        $this->assertSame(0, Gudang::count());
    }
}
