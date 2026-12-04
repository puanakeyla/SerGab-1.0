<?php

namespace Tests\Feature\Monitoring;

use App\Models\DataMakloonMpp;
use App\Models\DataMakloonTerima;
use App\Models\DataPengadaan;
use App\Models\PoDetail;
use App\Models\Role;
use App\Models\User;
use App\Services\Transaksi\TransaksiStageService;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** KF-07: Neraca Gabah per Makloon & kartu ringkasan Rekap Transaksi. */
class RekapNeracaTest extends TestCase
{
    use RefreshDatabase;

    private User $makloon;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
        $this->makloon = $this->buatUser('makloon');
        $this->admin = $this->buatUser('admin');
        $this->buatUser('makloon'); // mitra tanpa data: tidak boleh tampil
        $this->siapkanData();
    }

    public function test_neraca_gabah_per_makloon(): void
    {
        Sanctum::actingAs($this->admin);

        $this->getJson('/api/monitoring/rekap-makloon')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.makloon_user_id', $this->makloon->id)
            ->assertJsonPath('data.0.gabah_diterima', 1960)
            ->assertJsonPath('data.0.gabah_sudah_in', 980)
            ->assertJsonPath('data.0.gabah_belum_in', 980)
            ->assertJsonPath('data.0.gabah_spp', 980)
            ->assertJsonPath('data.0.gabah_belum_spp', 980)
            ->assertJsonPath('data.0.estimasi_gabah', 11000)
            ->assertJsonPath('data.0.olah_rekap', 10000)
            ->assertJsonPath('data.0.belum_adm_belum_olah', -9020)
            ->assertJsonPath('data.0.stok_pengurang_gudang', -10020)
            ->assertJsonPath('data.0.olah_selesai', 10000)
            ->assertJsonPath('data.0.stok_real', -9020)
            ->assertJsonPath('data.0.hgl', 5100)
            ->assertJsonPath('data.0.broken', 1.5)
            ->assertJsonPath('data.0.reject', 20)
            ->assertJsonPath('data.0.rendemen', 51)
            ->assertJsonPath('data.0.hgl_operasi', 5100)
            ->assertJsonPath('data.0.hgl_belum_adm', 0)
            ->assertJsonPath('data.0.persentase_olah', 1020.41);
    }

    public function test_neraca_hanya_untuk_admin(): void
    {
        Sanctum::actingAs($this->makloon);
        $this->getJson('/api/monitoring/rekap-makloon')->assertForbidden();
    }

    public function test_ringkasan_rekap_dari_seluruh_data_bukan_halaman(): void
    {
        Sanctum::actingAs($this->admin);

        $this->getJson('/api/transaksi/rekap?per_page=1')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('ringkasan.total_transaksi', 2)
            ->assertJsonPath('ringkasan.total_tjp', 0)
            ->assertJsonPath('ringkasan.total_mpp', 2)
            ->assertJsonPath('ringkasan.total_po', 1)
            ->assertJsonPath('ringkasan.kuantum_mpp', 1960)
            ->assertJsonPath('ringkasan.kuantum_gabungan', 1960);
    }

    private function siapkanData(): void
    {
        $a = $this->buatMppDiterima();
        $b = $this->buatMppDiterima();

        // A: punya No. IN dan PO-nya diterima Keuangan. B: hanya di PO yang dibatalkan.
        $po = DataPengadaan::create($this->po('PO-1', 'lengkap') + ['review_status' => 'diterima']);
        PoDetail::create(['data_pengadaan_id' => $po->id, 'transaksi_id' => $a, 'kuantum_kontribusi' => 980, 'no_in' => 'IN-1']);
        $batal = DataPengadaan::create($this->po('PO-BATAL', 'dibatalkan'));
        PoDetail::create(['data_pengadaan_id' => $batal->id, 'transaksi_id' => $b, 'kuantum_kontribusi' => 980, 'no_in' => 'IN-X']);

        $mo = DB::table('mo')->insertGetId([
            'no_mo' => 'MO-1', 'makloon_user_id' => $this->makloon->id, 'status' => 'selesai',
            'current_stage' => 'selesai', 'no_out' => 'OUT/2026/00001', 'created_by' => $this->admin->id,
        ]);

        // P1 selesai lewat MO; P2 HGL diterima tapi LHPK belum.
        $this->buatPengolahan('P1', 'selesai', $mo, 5100, 10000, true, ['broken_kg' => 1.5, 'reject_kg' => 20]);
        $this->buatPengolahan('P2', 'menunggu_review', null, 510, 1000, false);
    }

    private function buatPengolahan(string $no, string $status, ?int $mo, float $hgl, float $olah, bool $lhpkDiterima, array $mutu = []): void
    {
        $id = DB::table('pengolahan_gabah')->insertGetId([
            'no_pengolahan' => $no, 'alur' => 'GDG', 'current_stage' => $status === 'selesai' ? 'selesai' : 'operasi',
            'status' => $status, 'makloon_user_id' => $this->makloon->id, 'mo_id' => $mo, 'created_by' => $this->admin->id,
        ]);
        DB::table('data_hgl')->insert([
            'pengolahan_gabah_id' => $id, 'hgl_kg' => $hgl,
            'submitted_by' => $this->admin->id, 'locked_at' => now(),
        ]);
        DB::table('data_lhpk')->insert([
            'pengolahan_gabah_id' => $id, 'no_lhpk' => "LHPK-$no", 'kuantum_olah_kg' => $olah,
            'submitted_by' => $this->admin->id, 'locked_at' => $lhpkDiterima ? now() : null,
        ] + $mutu);
    }

    private function buatMppDiterima(): string
    {
        $stage = app(TransaksiStageService::class);
        $ub = $this->buatUser('ub_jastasma');
        $t = $stage->createTransaksi($this->makloon);
        $stage->submitStage($t, $this->makloon, 'makloon', DataMakloonMpp::class, [
            'id_pemasok' => 'PEMASOK-'.uniqid(), 'supir' => 'Supir', 'plat_mobil' => 'B 2 ABC',
            'desa' => 'Desa', 'kecamatan' => 'Kec', 'kabupaten' => 'Kab',
            'tanggal_bongkar' => '2026-07-10', 'kuantum' => 1000, 'jarak_ke_makloon_km' => 7,
        ]);
        $stage->terima($t->fresh(), $this->makloon);
        $stage->submitStage($t->fresh(), $this->makloon, 'makloon_terima', DataMakloonTerima::class, ['kuantum_bongkar' => 980]);
        $stage->terima($t->fresh(), $ub);

        return $t->id_transaksi;
    }

    private function po(string $no, string $status): array
    {
        return [
            'tanggal_bongkar' => '2026-07-10', 'id_pemasok' => 'P', 'makloon_user_id' => $this->makloon->id,
            'total_kuantum' => 980, 'total_harga' => 980 * 6500, 'no_po' => $no, 'status' => $status,
        ];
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
