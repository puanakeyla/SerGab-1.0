<?php

namespace Tests\Feature\Transaksi;

use App\Models\DataJemputPangan;
use App\Models\DataMakloonMpp;
use App\Models\DataMakloonTerima;
use App\Models\DataMakloonTjp;
use App\Models\DataPengadaan;
use App\Models\PoDetail;
use App\Models\Role;
use App\Models\Transaksi;
use App\Models\User;
use App\Services\Transaksi\TransaksiStageService;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Plafon jaminan makloon: gabah di tangan + kiriman tidak boleh melebihi kapasitas total. */
class JaminanMakloonTest extends TestCase
{
    use RefreshDatabase;

    protected bool $jaminanOtomatis = false;

    private TransaksiStageService $stage;

    private User $makloon;

    private User $operasi;

    private User $ub;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
        $this->stage = app(TransaksiStageService::class);
        $this->makloon = $this->buatUser('makloon');
        $this->operasi = $this->buatUser('operasi');
        $this->ub = $this->buatUser('ub_jastasma');
    }

    public function test_kiriman_ditolak_bila_jaminan_belum_diatur_tapi_draft_boleh(): void
    {
        $t = $this->mppSampaiTerima();

        $this->stage->saveDraft($t, $this->makloon, 'makloon_terima', DataMakloonTerima::class, ['kuantum_bongkar' => 100]);

        $this->assertDitolak(fn () => $this->kirimTerima($t, 100), 'Jaminan makloon belum diatur Operasi');
    }

    public function test_tjp_dicek_terhadap_makloon_dari_data_jemput_pangan(): void
    {
        $t = $this->tjpSampaiMakloon();

        $this->assertDitolak(fn () => $this->stage->submitStage($t, $this->makloon, 'makloon', DataMakloonTjp::class, $this->dataTjp(100)), 'Jaminan makloon belum diatur Operasi');

        $this->aturJaminan(1000)->assertCreated();
        $this->assertDitolak(fn () => $this->stage->submitStage($t->fresh(), $this->makloon, 'makloon', DataMakloonTjp::class, $this->dataTjp(1001)), 'Kiriman anda ditolak');
        $this->stage->submitStage($t->fresh(), $this->makloon, 'makloon', DataMakloonTjp::class, $this->dataTjp(1000));
        $this->assertSame('ub_jastasma', $t->fresh()->current_stage);
    }

    public function test_plafon_berputar_sesuai_contoh_aturan(): void
    {
        $this->aturJaminan(10000)->assertCreated();

        // 8.000 kg bongkar diterima + punya No. IN; gudang terima HGL 2.040 kg (= 4.000 kg gabah).
        $lama = $this->mppSampaiTerima();
        $this->kirimTerima($lama, 8000);
        $this->stage->terima($lama->fresh(), $this->ub);
        $po = DataPengadaan::create([
            'tanggal_bongkar' => '2026-07-10', 'id_pemasok' => 'P', 'makloon_user_id' => $this->makloon->id,
            'total_kuantum' => 8000, 'total_harga' => 8000 * 6500, 'no_po' => 'PO-1',
        ]);
        PoDetail::create(['data_pengadaan_id' => $po->id, 'transaksi_id' => $lama->id_transaksi, 'kuantum_kontribusi' => 8000, 'no_in' => 'IN-1']);
        $p = DB::table('pengolahan_gabah')->insertGetId([
            'no_pengolahan' => 'P1', 'alur' => 'GDG', 'current_stage' => 'ub_jastasma', 'status' => 'menunggu_review',
            'makloon_user_id' => $this->makloon->id, 'created_by' => $this->operasi->id,
        ]);
        DB::table('data_hgl')->insert(['pengolahan_gabah_id' => $p, 'hgl_kg' => 2040, 'submitted_by' => $this->operasi->id, 'locked_at' => now()]);

        Sanctum::actingAs($this->makloon);
        $this->getJson('/api/jaminan-saya')->assertOk()
            ->assertJsonPath('data.gabah_masuk_kg', 8000)
            ->assertJsonPath('data.gabah_kembali_kg', 4000)
            ->assertJsonPath('data.gabah_ditangan_kg', 4000)
            ->assertJsonPath('data.sisa_dapat_diinput_kg', 6000);

        $baru = $this->mppSampaiTerima();
        $this->assertDitolak(fn () => $this->kirimTerima($baru, 6001), 'Kiriman anda ditolak');
        $this->kirimTerima($baru->fresh(), 6000);
        $this->assertSame('menunggu_review', DataMakloonTerima::where('transaksi_id', $baru->id_transaksi)->value('status'));
    }

    public function test_operasi_mengatur_dan_memantau_makloon_tidak_bisa(): void
    {
        $this->aturJaminan(5000, 'Bank Garansi BNI')->assertCreated();
        $this->aturJaminan(7000, 'Bank Garansi BNI')->assertOk(); // simpan ulang menimpa

        $this->getJson('/api/operasi/jaminan-makloon')->assertOk()
            ->assertJsonPath('data.0.makloon_user_id', $this->makloon->id)
            ->assertJsonPath('data.0.jaminan.kapasitas_total_kg', 7000)
            ->assertJsonPath('data.0.jaminan.bentuk_jaminan', 'Bank Garansi BNI')
            ->assertJsonPath('data.0.pantauan.sisa_dapat_diinput_kg', 7000)
            ->assertJsonPath('data.0.pantauan.melewati_batas', false);
        $this->assertDatabaseCount('jaminan_makloon', 1);
        $this->assertDatabaseHas('audit_logs', ['aksi' => 'jaminan_makloon_update']);

        Sanctum::actingAs($this->makloon);
        $this->getJson('/api/operasi/jaminan-makloon')->assertForbidden();
        $this->postJson('/api/operasi/jaminan-makloon', ['makloon_user_id' => $this->makloon->id, 'jaminan_rp' => 1, 'kapasitas_total_kg' => 1e9])->assertForbidden();
    }

    private function aturJaminan(float $kapasitas, ?string $bentuk = null)
    {
        Sanctum::actingAs($this->operasi);

        return $this->postJson('/api/operasi/jaminan-makloon', [
            'makloon_user_id' => $this->makloon->id, 'bentuk_jaminan' => $bentuk,
            'jaminan_rp' => 100000000, 'kapasitas_total_kg' => $kapasitas,
        ]);
    }

    private function assertDitolak(callable $aksi, string $pesan): void
    {
        try {
            $aksi();
            $this->fail('Kiriman seharusnya ditolak.');
        } catch (ValidationException $e) {
            $this->assertStringContainsString($pesan, collect($e->errors())->flatten()->implode(' '));
        }
    }

    private function mppSampaiTerima(): Transaksi
    {
        $t = $this->stage->createTransaksi($this->makloon);
        $this->stage->submitStage($t, $this->makloon, 'makloon', DataMakloonMpp::class, [
            'id_pemasok' => 'PEMASOK-'.uniqid(), 'supir' => 'Supir', 'plat_mobil' => 'B 2 ABC',
            'desa' => 'Desa', 'kecamatan' => 'Kec', 'kabupaten' => 'Kab',
            'tanggal_bongkar' => '2026-07-10', 'kuantum' => 99999, 'jarak_ke_makloon_km' => 7,
        ]);
        $this->stage->terima($t->fresh(), $this->makloon);

        return $t->fresh();
    }

    private function kirimTerima(Transaksi $t, float $kg): void
    {
        $this->stage->submitStage($t, $this->makloon, 'makloon_terima', DataMakloonTerima::class, ['kuantum_bongkar' => $kg]);
    }

    private function tjpSampaiMakloon(): Transaksi
    {
        $jp = $this->buatUser('jemput_pangan');
        $t = $this->stage->createTransaksi($jp);
        $this->stage->submitStage($t, $jp, 'jemput_pangan', DataJemputPangan::class, [
            'id_pemasok' => 'PEMASOK-'.uniqid(), 'supir' => 'Supir', 'plat_mobil' => 'B 1 XYZ',
            'nama_poktan_gapoktan' => 'Poktan', 'desa' => 'Desa', 'kecamatan' => 'Kec', 'kabupaten' => 'Kab',
            'makloon_user_id' => $this->makloon->id, 'tanggal_kirim' => '2026-07-09', 'kuantum' => 100, 'jarak_ke_makloon_km' => 5,
        ]);
        $this->stage->terima($t->fresh(), $this->makloon);

        return $t->fresh();
    }

    private function dataTjp(float $kg): array
    {
        return ['tanggal_bongkar' => '2026-07-10', 'kuantum_bongkar' => $kg];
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
