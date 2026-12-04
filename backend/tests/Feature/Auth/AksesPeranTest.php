<?php

namespace Tests\Feature\Auth;

use App\Models\Role;
use App\Models\User;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AksesPeranTest extends TestCase
{
    use RefreshDatabase;

    private function me(string $role): array
    {
        $this->seed(RoleSeeder::class);
        $user = User::factory()->create(['role_id' => Role::where('nama_role', $role)->value('id')]);

        return $this->actingAs($user)->getJson('/api/me')->assertOk()->json('user.akses');
    }

    public function test_makloon_mendapat_menu_dan_tombol_lapangan(): void
    {
        $akses = $this->me('makloon');

        $this->assertSame(['/transaksi/baru-mpp', '/rekap'], array_column($akses['web']['menu'], 'path'));
        $this->assertSame(['/transaksi', '/foto', '/rekap'], array_column($akses['mobile']['menu'], 'path'));
        $this->assertSame(['transaksi.buat', 'foto.unggah'], $akses['aksi']);
    }

    public function test_admin_boleh_buka_form_buat_tapi_tidak_tampil_di_menu(): void
    {
        $akses = $this->me('admin');

        $this->assertContains('/transaksi/baru', $akses['web']['halaman']);
        $this->assertNotContains('/transaksi/baru', array_column($akses['web']['menu'], 'path'));
        $this->assertSame(['/foto', '/pengolahan-gabah', '/rekap', '/rekap-pengolahan'], array_column($akses['mobile']['menu'], 'path'));
        $this->assertNotContains('transaksi.buat', $akses['aksi']);
        $this->assertContains('foto.hapus', $akses['aksi']);
    }

    public function test_keuangan_buka_halaman_keuangan_tanpa_tombol_kelola_po(): void
    {
        $akses = $this->me('keuangan');

        $this->assertContains('/keuangan', $akses['web']['halaman']);
        $this->assertSame(['po.bayar'], $akses['aksi']);
    }

    public function test_menu_pengolahan_gabah_hanya_untuk_role_modul(): void
    {
        foreach (['gudang', 'ub_jastasma', 'operasi', 'pengadaan', 'admin'] as $role) {
            $akses = $this->me($role);
            $this->assertContains('/pengolahan-gabah', $akses['web']['halaman'], $role);
            $this->assertContains('/pengolahan-gabah', array_column($akses['mobile']['menu'], 'path'), $role);
        }

        $akses = $this->me('makloon');
        $this->assertNotContains('/pengolahan-gabah', $akses['web']['halaman']);
        $this->assertNotContains('/pengolahan-gabah', array_column($akses['mobile']['menu'], 'path'));
    }
}
