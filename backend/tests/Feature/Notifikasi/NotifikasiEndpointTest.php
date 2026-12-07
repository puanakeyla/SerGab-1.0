<?php

namespace Tests\Feature\Notifikasi;

use App\Models\Notifikasi;
use App\Models\Role;
use App\Models\User;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** KF-08: daftar notifikasi milik sendiri & tandai dibaca. */
class NotifikasiEndpointTest extends TestCase
{
    use RefreshDatabase;

    private User $saya;

    private User $lain;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
        $this->saya = $this->buatUser('pengadaan');
        $this->lain = $this->buatUser('pengadaan');
    }

    public function test_daftar_hanya_milik_sendiri_dengan_jumlah_belum_dibaca(): void
    {
        $this->notif($this->saya, 'A');
        $this->notif($this->saya, 'B', now());
        $this->notif($this->lain, 'Rahasia');

        Sanctum::actingAs($this->saya);
        $this->getJson('/api/notifikasi')->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('unread_count', 1)
            ->assertJsonMissing(['judul' => 'Rahasia']);
    }

    public function test_filter_belum_dibaca_di_server_melewati_batas_limit(): void
    {
        // Satu belum dibaca yang tertimbun di bawah 3 notifikasi baru yang sudah dibaca.
        $lama = $this->notif($this->saya, 'Lama belum dibaca');
        $lama->forceFill(['created_at' => now()->subDay()])->save();
        foreach (range(1, 3) as $i) {
            $this->notif($this->saya, "Baru $i", now());
        }

        Sanctum::actingAs($this->saya);
        $this->getJson('/api/notifikasi?limit=2')->assertJsonMissing(['judul' => 'Lama belum dibaca']);
        $this->getJson('/api/notifikasi?limit=2&belum_dibaca=1')
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.judul', 'Lama belum dibaca');
    }

    public function test_tandai_dibaca_satu_dan_semua(): void
    {
        $a = $this->notif($this->saya, 'A');
        $this->notif($this->saya, 'B');
        $milikLain = $this->notif($this->lain, 'C');

        Sanctum::actingAs($this->saya);
        $this->patchJson("/api/notifikasi/{$a->id}/read")->assertOk();
        $this->assertNotNull($a->fresh()->read_at);
        $this->getJson('/api/notifikasi')->assertJsonPath('unread_count', 1);

        // Notifikasi orang lain: seolah tidak ada, dan tidak ikut tertandai.
        $this->patchJson("/api/notifikasi/{$milikLain->id}/read")->assertNotFound();
        $this->patchJson('/api/notifikasi/read-all')->assertOk();
        $this->getJson('/api/notifikasi')->assertJsonPath('unread_count', 0);
        $this->assertNull($milikLain->fresh()->read_at);
    }

    private function notif(User $user, string $judul, $readAt = null): Notifikasi
    {
        return Notifikasi::create([
            'user_id' => $user->id, 'tipe' => 'dikirim', 'judul' => $judul,
            'pesan' => $judul, 'read_at' => $readAt,
        ]);
    }

    private function buatUser(string $role): User
    {
        return User::create([
            'username' => $role.'_'.uniqid(),
            'password' => bcrypt('secret'),
            'role_id' => Role::where('nama_role', $role)->value('id'),
        ]);
    }
}
