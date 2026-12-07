<?php

namespace Tests\Feature\Monitoring;

use App\Models\PengolahanGabah;
use App\Models\Role;
use App\Models\User;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class PengolahanMonitoringTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private int $n = 0;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
        $this->admin = $this->user('admin');
    }

    public function test_ringkasan_sebaran_dan_tren(): void
    {
        $this->buat('GDG', 'gudang', 'draft', '2026-01-10');
        $this->buat('GDG', 'operasi', 'menunggu_review', '2026-01-15', hgl: 1000, olah: 2500);
        // LHPK belum diterima tahap berikutnya: tidak ikut tren.
        $this->buat('GDG', 'ub_jastasma', 'menunggu_review', '2026-01-20', hgl: 400, olah: 900, terkunci: false);
        $this->buat('UBJ', 'ub_jastasma', 'ditolak', '2026-03-02', hgl: 500);
        $this->buat('GDG', 'selesai', 'selesai', '2026-03-20', hgl: 700, olah: 1800);
        $this->buat('UBJ', 'gudang', 'dibatalkan', '2026-03-21', hgl: 999, olah: 999);
        $this->buat('GDG', 'selesai', 'selesai', '2025-12-31', hgl: 100, olah: 300);

        $this->actingAs($this->admin)->getJson('/api/pengolahan-gabah/monitoring/ringkasan')
            ->assertOk()
            ->assertExactJson(['data' => ['total' => 6, 'menunggu_review' => 2, 'ditolak' => 1, 'selesai' => 2, 'dibatalkan' => 1]]);

        $sebaran = collect($this->getJson('/api/pengolahan-gabah/monitoring/sebaran-tahap')->assertOk()->json('data'))
            ->mapWithKeys(fn ($r) => ["{$r['alur']}.{$r['current_stage']}" => $r['jumlah']]);
        $this->assertCount(8, $sebaran);
        $this->assertSame(['GDG.gudang' => 1, 'GDG.ub_jastasma' => 1, 'GDG.operasi' => 1, 'UBJ.ub_jastasma' => 1], $sebaran->filter()->all());

        $tren = $this->getJson('/api/pengolahan-gabah/monitoring/tren-bulanan?tahun=2026')->assertOk()->json('data');
        $this->assertCount(12, $tren);
        $this->assertEquals(['bulan' => 1, 'jumlah' => 1, 'kuantum_olah_kg' => 2500, 'hgl_kg' => 1000], $tren[0]);
        $this->assertEquals(['bulan' => 3, 'jumlah' => 1, 'kuantum_olah_kg' => 1800, 'hgl_kg' => 700], $tren[2]);
        $this->assertSame(0, $tren[1]['jumlah']);
    }

    public function test_hanya_admin(): void
    {
        $this->actingAs($this->user('operasi'));
        foreach (['ringkasan', 'sebaran-tahap', 'tren-bulanan'] as $p) {
            $this->getJson("/api/pengolahan-gabah/monitoring/{$p}")->assertForbidden();
        }
    }

    private function user(string $role): User
    {
        return User::factory()->create(['role_id' => Role::where('nama_role', $role)->value('id')]);
    }

    private function buat(string $alur, string $stage, string $status, string $tanggal, ?float $hgl = null, ?float $olah = null, bool $terkunci = true): void
    {
        $p = PengolahanGabah::create([
            'no_pengolahan' => 'P-'.++$this->n,
            'alur' => $alur,
            'current_stage' => $stage,
            'status' => $status,
            'created_by' => $this->admin->id,
        ]);
        DB::table('pengolahan_gabah')->where('id', $p->id)->update(['created_at' => $tanggal]);
        if ($hgl !== null) {
            DB::table('data_hgl')->insert(['pengolahan_gabah_id' => $p->id, 'hgl_kg' => $hgl, 'submitted_by' => $this->admin->id]);
        }
        if ($olah !== null) {
            DB::table('data_lhpk')->insert([
                'pengolahan_gabah_id' => $p->id, 'tanggal_lhpk' => $tanggal, 'kuantum_olah_kg' => $olah,
                'locked_at' => $terkunci ? now() : null, 'submitted_by' => $this->admin->id,
            ]);
        }
    }
}
