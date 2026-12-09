<?php

namespace Tests\Feature\PengolahanGabah;

use App\Models\Gudang;
use App\Models\PengolahanGabah;
use App\Models\Role;
use App\Models\User;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class PengolahanGabahWorkflowTest extends TestCase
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

    public function test_alur_gdg_gudang_ubj_operasi_pengadaan_sampai_selesai(): void
    {
        $id = $this->buat($this->gudangUser, [
            'makloon_user_id' => $this->makloon->id,
            'gudang_id' => $this->gudang->id,
            'tanggal_terima' => '2026-11-25',
            'hgl_kg' => 7800,
            'estimasi_gabah_kg' => 20800,
            'plat_mobil' => 'B 8882 ZY',
            'supir' => 'CANDRA',
        ])->assertOk()
            ->assertJsonPath('data.alur', 'GDG')
            ->assertJsonPath('data.hgl.plat_mobil', 'B 8882 ZY')
            ->assertJsonPath('data.hgl.supir', 'CANDRA')
            ->assertJsonPath('data.hgl.estimasi_gabah_kg', '20800.00')
            ->assertJsonPath('data.current_stage', 'ub_jastasma')
            ->assertJsonPath('data.status', 'menunggu_review')
            ->json('data.id');

        // Belum menerima HGL: belum boleh mengirim LHPK.
        $this->actingAs($this->ubj)->patchJson("/api/pengolahan-gabah/{$id}/lhpk", [
            'no_lhpk' => 'LHPK-001', 'tanggal_lhpk' => '2026-11-26', 'kuantum_olah_kg' => 12500,
        ])->assertStatus(422)->assertJsonValidationErrors('status');

        $this->actingAs($this->ubj)->postJson("/api/pengolahan-gabah/{$id}/terima")
            ->assertOk()
            ->assertJsonPath('data.current_stage', 'ub_jastasma')
            ->assertJsonPath('data.aksi_tersedia', ['isi_lhpk'])
            ->assertJsonPath('data.tahapan.0.status', 'diterima');
        $this->assertNotNull(PengolahanGabah::find($id)->hgl->locked_at);

        $this->actingAs($this->ubj)->patchJson("/api/pengolahan-gabah/{$id}/lhpk", [
            'no_lhpk' => 'LHPK-001',
            'tanggal_lhpk' => '2026-11-26',
            'kuantum_olah_kg' => 12500,
            'ka1' => 14.2,
        ])->assertOk()
            ->assertJsonPath('data.current_stage', 'operasi')
            ->assertJsonPath('data.status', 'menunggu_review')
            ->assertJsonPath('data.rendemen', 62.4);

        // Operasi tidak menerima per pengolahan: meneruskan ke Pengadaan wajib lewat MO.
        $this->actingAs($this->operasi)->postJson("/api/pengolahan-gabah/{$id}/terima")
            ->assertStatus(422)->assertJsonValidationErrors('status');
        $this->jadikanJalurLama($id);

        $this->actingAs($this->pengadaan)->postJson("/api/pengolahan-gabah/{$id}/terima")
            ->assertStatus(422)->assertJsonValidationErrors('tanggal_out');

        $this->actingAs($this->pengadaan)->postJson("/api/pengolahan-gabah/{$id}/terima", ['tanggal_out' => '2026-11-30'])
            ->assertOk()
            ->assertJsonPath('data.status', 'selesai')
            ->assertJsonPath('data.current_stage', 'selesai')
            ->assertJsonPath('data.terkunci', true)
            ->assertJsonPath('data.no_out', sprintf('OUT/%d/00001', now()->year))
            ->assertJsonPath('data.tanggal_out', '2026-11-30')
            ->assertJsonPath('data.aksi_tersedia', []);

        $this->assertDatabaseHas('audit_logs', ['pengolahan_gabah_id' => $id, 'aksi' => 'kirim_pengolahan_gabah']);
        $this->assertDatabaseHas('audit_logs', ['pengolahan_gabah_id' => $id, 'aksi' => 'terima_pengolahan_gabah']);
    }

    public function test_alur_ubj_bergerak_ubj_ke_gudang_lalu_operasi(): void
    {
        $id = $this->buat($this->ubj, [
            'makloon_user_id' => $this->makloon->id,
            'gudang_id' => $this->gudang->id,
            'no_lhpk' => 'LHPK-002',
            'tanggal_lhpk' => '2026-11-26',
            'kuantum_olah_kg' => 10000,
        ])->assertOk()
            ->assertJsonPath('data.alur', 'UBJ')
            ->assertJsonPath('data.current_stage', 'gudang')
            ->json('data.id');

        $this->actingAs($this->gudangUser)->postJson("/api/pengolahan-gabah/{$id}/terima")
            ->assertOk()->assertJsonPath('data.aksi_tersedia', ['isi_hgl']);

        $this->actingAs($this->gudangUser)->patchJson("/api/pengolahan-gabah/{$id}/hgl", [
            'tanggal_terima' => '2026-11-27',
            'hgl_kg' => 6500,
            'estimasi_gabah_kg' => 20800,
            'plat_mobil' => 'B 8882 ZY',
            'supir' => 'CANDRA',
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
            'tanggal_terima' => '2026-11-25',
            'hgl_kg' => 8000,
            'estimasi_gabah_kg' => 20800,
            'plat_mobil' => 'B 8882 ZY',
            'supir' => 'CANDRA',
        ])->assertOk()
            ->assertJsonPath('data.current_stage', 'ub_jastasma')
            ->assertJsonPath('data.status', 'menunggu_review');

        $this->actingAs($this->ubj)->postJson("/api/pengolahan-gabah/{$id}/terima")->assertOk();
        $this->actingAs($this->ubj)->postJson("/api/pengolahan-gabah/{$id}/tolak", ['alasan' => 'Sudah diterima'])
            ->assertStatus(422)->assertJsonValidationErrors('status');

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

        // KF-08: tiap pindah tahap memberi tahu role yang kini harus bertindak.
        $notif = fn (User $u, string $judul) => \App\Models\Notifikasi::where('user_id', $u->id)
            ->where('tipe', 'pengolahan_gabah')->where('judul', $judul)->get();
        $this->assertTrue($notif($this->ubj, 'Pengolahan menunggu diperiksa')->isNotEmpty());
        $this->assertTrue($notif($this->gudangUser, 'Data diterima dan dikunci')->isNotEmpty());
        $ditolak = $notif($this->gudangUser, 'Pengolahan ditolak dan perlu diperbaiki')->first();
        $this->assertStringContainsString('Periksa kembali nota timbang', $ditolak->pesan);
        $this->assertSame($id, $ditolak->data['pengolahan_gabah_id']);
        $this->assertTrue($notif($this->ubj, 'Pengolahan ditolak dan perlu diperbaiki')->isNotEmpty());
        $this->assertTrue($notif($this->operasi, 'Pengolahan menunggu diperiksa')->isNotEmpty());
        // Pelaku tidak menerima notifikasi aksinya sendiri.
        $this->assertFalse($notif($this->gudangUser, 'Pengolahan menunggu diperiksa')->isNotEmpty());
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
            'tanggal_terima' => '2026-11-25',
            'hgl_kg' => 100,
            'estimasi_gabah_kg' => 20800,
            'plat_mobil' => 'B 8882 ZY',
            'supir' => 'CANDRA',
        ])->assertForbidden();

        $this->actingAs($this->operasi)->postJson("/api/pengolahan-gabah/{$id}/tolak", ['alasan' => 'Belum tahap operasi'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('status');

        $this->actingAs($this->gudangUser)->patchJson("/api/pengolahan-gabah/{$id}/hgl", [
            'tanggal_terima' => '2026-11-25',
            'hgl_kg' => 100,
            'estimasi_gabah_kg' => 20800,
            'plat_mobil' => 'B 8882 ZY',
            'supir' => 'CANDRA',
        ])->assertStatus(422)
            ->assertJsonValidationErrors('status');

        $this->assertDatabaseHas('pengolahan_gabah', [
            'id' => $id,
            'current_stage' => 'ub_jastasma',
            'status' => 'menunggu_review',
        ]);
    }

    public function test_petugas_gudang_boleh_memilih_gudang_mana_saja(): void
    {
        $lain = Gudang::create(['kode_gudang' => 'GD-02', 'nama_gudang' => 'Gudang Dua', 'is_active' => true]);

        $this->buat($this->gudangUser, [
            'makloon_user_id' => $this->makloon->id,
            'gudang_id' => $lain->id,
            'tanggal_terima' => '2026-11-25',
            'hgl_kg' => 7800,
            'estimasi_gabah_kg' => 20800,
            'plat_mobil' => 'B 8882 ZY',
            'supir' => 'CANDRA',
        ])->assertOk()->assertJsonPath('data.gudang.id', $lain->id);

        // Alur UBJ ke gudang lain tetap bisa dikerjakan petugas Gudang mana pun.
        $id = $this->buat($this->ubj, [
            'makloon_user_id' => $this->makloon->id,
            'gudang_id' => $lain->id,
            'no_lhpk' => 'LHPK-LAIN',
            'tanggal_lhpk' => '2026-11-26',
            'kuantum_olah_kg' => 10000,
        ])->assertOk()->json('data.id');

        $this->actingAs($this->gudangUser)->getJson("/api/pengolahan-gabah/{$id}")
            ->assertOk()
            ->assertJsonPath('data.aksi_tersedia', ['terima', 'tolak']);
    }

    public function test_gudang_wajib_dipilih_dan_harus_aktif(): void
    {
        $this->actingAs($this->gudangUser)->postJson('/api/pengolahan-gabah', ['makloon_user_id' => $this->makloon->id])
            ->assertStatus(422)
            ->assertJsonValidationErrors('gudang_id');

        $nonaktif = Gudang::create(['kode_gudang' => 'GD-X', 'nama_gudang' => 'Tutup', 'is_active' => false]);
        $this->buat($this->gudangUser, [
            'makloon_user_id' => $this->makloon->id,
            'gudang_id' => $nonaktif->id,
            'tanggal_terima' => '2026-11-25',
            'hgl_kg' => 1,
            'estimasi_gabah_kg' => 1,
            'plat_mobil' => 'B 1',
            'supir' => 'A',
        ])->assertStatus(422);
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

        $this->buat($this->ubj, $payload)->assertOk();
        $this->buat($this->ubj, $payload)
            ->assertStatus(422)
            ->assertJsonValidationErrors(['no_lhpk' => 'Nomor LHPK sudah digunakan.']);
    }

    private function buatGdg(): int
    {
        return $this->buat($this->gudangUser, [
            'makloon_user_id' => $this->makloon->id,
            'gudang_id' => $this->gudang->id,
            'tanggal_terima' => '2026-11-25',
            'hgl_kg' => 7800,
            'estimasi_gabah_kg' => 20800,
            'plat_mobil' => 'B 8882 ZY',
            'supir' => 'CANDRA',
        ])->assertOk()->json('data.id');
    }

    private function buatUser(string $role, array $attributes = []): User
    {
        return User::factory()->create([
            'role_id' => Role::where('nama_role', $role)->value('id'),
            ...$attributes,
        ]);
    }

    public function test_form_hgl_wajib_estimasi_plat_dan_supir(): void
    {
        $this->buat($this->gudangUser, [
            'makloon_user_id' => $this->makloon->id,
            'gudang_id' => $this->gudang->id,
            'tanggal_terima' => '2026-11-25',
            'hgl_kg' => 7800,
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['estimasi_gabah_kg', 'plat_mobil', 'supir']);
    }

    public function test_pengadaan_menolak_ke_operasi_dan_operasi_membuka_kunci_lhpk(): void
    {
        $id = $this->sampaiPengadaan();

        $this->actingAs($this->pengadaan)->postJson("/api/pengolahan-gabah/{$id}/tolak", ['alasan' => 'Kuantum belum sesuai'])
            ->assertOk()
            ->assertJsonPath('data.current_stage', 'operasi')
            ->assertJsonPath('data.status', 'ditolak')
            ->assertJsonPath('data.tahapan.2.status', 'ditolak');

        $this->actingAs($this->operasi)->getJson("/api/pengolahan-gabah/{$id}")
            ->assertJsonPath('data.aksi_tersedia', ['masuk_mo', 'tolak']);

        $this->actingAs($this->operasi)->postJson("/api/pengolahan-gabah/{$id}/tolak", ['alasan' => 'Perbaiki LHPK'])
            ->assertOk()
            ->assertJsonPath('data.current_stage', 'ub_jastasma')
            ->assertJsonPath('data.aksi_tersedia', []);
        $this->assertNull(PengolahanGabah::find($id)->lhpk->locked_at);
        $this->assertNotNull(PengolahanGabah::find($id)->hgl->locked_at);

        $this->actingAs($this->ubj)->getJson("/api/pengolahan-gabah/{$id}")
            ->assertJsonPath('data.aksi_tersedia', ['isi_lhpk']);
    }

    /** Foto beku setelah dikirim: tidak bisa ditukar saat tahap berikutnya sedang memeriksa. */
    public function test_foto_tidak_bisa_diganti_setelah_data_dikirim(): void
    {
        $id = $this->buatGdg();

        $this->actingAs($this->gudangUser);
        $this->unggahFoto($id, 'hgl')->assertStatus(422);
        $this->actingAs($this->ubj);
        $this->unggahFoto($id, 'lhpk')->assertStatus(422);

        // Setelah ditolak, pemilik data boleh mengganti fotonya lagi.
        $this->actingAs($this->ubj)->postJson("/api/pengolahan-gabah/{$id}/tolak", ['alasan' => 'Foto nota buram'])->assertOk();
        $this->actingAs($this->gudangUser);
        $this->unggahFoto($id, 'hgl')->assertCreated();
    }

    private function sampaiPengadaan(): int
    {
        $id = $this->buatGdg();
        $this->actingAs($this->ubj)->postJson("/api/pengolahan-gabah/{$id}/terima")->assertOk();
        $this->actingAs($this->ubj)->patchJson("/api/pengolahan-gabah/{$id}/lhpk", [
            'no_lhpk' => 'LHPK-PGD', 'tanggal_lhpk' => '2026-11-26', 'kuantum_olah_kg' => 12500,
        ])->assertOk();
        $this->jadikanJalurLama($id);

        return $id;
    }

    /**
     * Pengolahan jalur lama: diteruskan Operasi ke Pengadaan tanpa MO sebelum review MO ada.
     * Tidak bisa lagi dibuat lewat API, tapi data seperti ini masih harus bisa diselesaikan Pengadaan.
     */
    private function jadikanJalurLama(int $id): void
    {
        $p = PengolahanGabah::find($id);
        $p->lhpk->update(['locked_at' => now(), 'locked_by' => $this->operasi->id]);
        $p->update(['current_stage' => 'pengadaan', 'status' => 'menunggu_review']);
    }

    public function test_buat_seperti_tjp_draft_lalu_isi_tahap_pertama_di_detail(): void
    {
        $id = $this->actingAs($this->gudangUser)->postJson('/api/pengolahan-gabah', ['gudang_id' => $this->gudang->id])
            ->assertCreated()
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.current_stage', 'gudang')
            ->assertJsonPath('data.makloon', null)
            ->assertJsonPath('data.aksi_tersedia', ['isi_hgl'])
            ->assertJsonPath('data.tahapan.0.status', 'diproses')
            ->json('data.id');

        $hgl = ['tanggal_terima' => '2026-11-25', 'hgl_kg' => 7800, 'estimasi_gabah_kg' => 20800, 'plat_mobil' => 'B 1', 'supir' => 'A'];
        $this->actingAs($this->gudangUser)->patchJson("/api/pengolahan-gabah/{$id}/hgl", $hgl)
            ->assertStatus(422)->assertJsonValidationErrors('makloon_user_id');

        $this->actingAs($this->gudangUser)->patchJson("/api/pengolahan-gabah/{$id}/hgl", [...$hgl, 'makloon_user_id' => $this->makloon->id])
            ->assertOk()
            ->assertJsonPath('data.makloon.id', $this->makloon->id)
            ->assertJsonPath('data.current_stage', 'ub_jastasma')
            ->assertJsonPath('data.status', 'menunggu_review');
    }

    public function test_simpan_draft_di_server_bisa_belum_lengkap_lalu_dikirim(): void
    {
        $id = $this->actingAs($this->gudangUser)->postJson('/api/pengolahan-gabah', ['gudang_id' => $this->gudang->id])
            ->assertCreated()->json('data.id');

        // Draft boleh belum lengkap dan tidak memindahkan tahap.
        $this->actingAs($this->gudangUser)->patchJson("/api/pengolahan-gabah/{$id}/hgl", [
            'aksi' => 'draft', 'makloon_user_id' => $this->makloon->id, 'plat_mobil' => 'B 8882 ZY',
        ])->assertOk()
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.current_stage', 'gudang')
            ->assertJsonPath('data.makloon.id', $this->makloon->id)
            ->assertJsonPath('data.hgl.plat_mobil', 'B 8882 ZY')
            ->assertJsonPath('data.hgl.hgl_kg', null)
            ->assertJsonPath('data.rendemen', null);

        // Kirim tetap menuntut isian lengkap; Makloon dari draft dipakai.
        $this->actingAs($this->gudangUser)->patchJson("/api/pengolahan-gabah/{$id}/hgl", ['plat_mobil' => 'B 8882 ZY'])
            ->assertStatus(422)->assertJsonValidationErrors(['tanggal_terima', 'hgl_kg', 'estimasi_gabah_kg', 'supir']);
        $this->actingAs($this->gudangUser)->patchJson("/api/pengolahan-gabah/{$id}/hgl", [
            'tanggal_terima' => '2026-11-25', 'hgl_kg' => 7800, 'estimasi_gabah_kg' => 20800, 'plat_mobil' => 'B 8882 ZY', 'supir' => 'CANDRA',
        ])->assertOk()->assertJsonPath('data.current_stage', 'ub_jastasma');

        // UB Jastasma belum boleh menyimpan draft LHPK sebelum menerima HGL.
        $this->actingAs($this->ubj)->patchJson("/api/pengolahan-gabah/{$id}/lhpk", ['aksi' => 'draft', 'no_lhpk' => 'L-1'])
            ->assertStatus(422)->assertJsonValidationErrors('status');
        $this->actingAs($this->ubj)->postJson("/api/pengolahan-gabah/{$id}/terima")->assertOk();
        $this->actingAs($this->ubj)->patchJson("/api/pengolahan-gabah/{$id}/lhpk", ['aksi' => 'draft', 'no_lhpk' => 'L-1'])
            ->assertOk()
            ->assertJsonPath('data.current_stage', 'ub_jastasma')
            ->assertJsonPath('data.lhpk.no_lhpk', 'L-1');
    }

    /** Pola TJP/MPP: buat draft (pilih gudang), lalu kirim data tahap pertama dari halaman detail. */
    private function buat(User $user, array $data): TestResponse
    {
        $buat = $this->actingAs($user)->postJson('/api/pengolahan-gabah', ['gudang_id' => $data['gudang_id'] ?? null]);
        if ($buat->status() !== 201) {
            return $buat;
        }
        unset($data['gudang_id']);
        $jenis = $user->role->nama_role === 'gudang' ? 'hgl' : 'lhpk';

        return $this->actingAs($user)->patchJson("/api/pengolahan-gabah/{$buat->json('data.id')}/{$jenis}", $data);
    }

    /**
     * Kirim HGL/LHPK mewajibkan foto, jadi tes yang mengirim mengikuti urutan klien:
     * simpan draft, unggah foto, lalu kirim. Draft & unggah yang gagal (mis. role salah)
     * diabaikan; yang diperiksa tetap respons kirim.
     */
    public function patchJson($uri, array $data = [], array $headers = [], $options = 0): TestResponse
    {
        if (preg_match('#/api/pengolahan-gabah/(\d+)/(hgl|lhpk)$#', $uri, $m) && ($data['aksi'] ?? null) !== 'draft') {
            parent::patchJson($uri, [...$data, 'aksi' => 'draft']);
            $this->unggahFoto((int) $m[1], $m[2]);
        }

        return parent::patchJson($uri, $data, $headers, $options);
    }

    private function unggahFoto(int $id, string $jenis): TestResponse
    {
        return $this->post("/api/pengolahan-gabah/{$id}/foto", [
            'jenis_foto' => $jenis === 'hgl' ? 'foto_nota_timbang' : 'foto_lhpk',
            'foto' => UploadedFile::fake()->image('nota.jpg'),
        ], ['Accept' => 'application/json']);
    }

    public function test_kirim_hgl_tanpa_foto_nota_timbang_ditolak_dan_tidak_pindah_tahap(): void
    {
        $id = $this->actingAs($this->gudangUser)->postJson('/api/pengolahan-gabah', ['gudang_id' => $this->gudang->id])->json('data.id');
        $hgl = ['tanggal_terima' => '2026-11-25', 'hgl_kg' => 7800, 'estimasi_gabah_kg' => 20800, 'plat_mobil' => 'B 1 ZY', 'supir' => 'CANDRA', 'makloon_user_id' => $this->makloon->id];

        parent::patchJson("/api/pengolahan-gabah/{$id}/hgl", [...$hgl, 'aksi' => 'draft'])->assertOk();
        parent::patchJson("/api/pengolahan-gabah/{$id}/hgl", $hgl)->assertStatus(422)->assertJsonValidationErrors('foto');
        $p = PengolahanGabah::find($id);
        $this->assertSame(['gudang', 'draft'], [$p->current_stage, $p->status]);

        $this->unggahFoto($id, 'hgl')->assertCreated();
        Storage::disk('foto-transaksi')->assertExists(PengolahanGabah::find($id)->hgl->getFirstMedia('foto_nota_timbang')->getPathRelativeToRoot());

        parent::patchJson("/api/pengolahan-gabah/{$id}/hgl", $hgl)->assertOk()
            ->assertJsonPath('data.current_stage', 'ub_jastasma')
            ->assertJsonPath('data.status', 'menunggu_review');
    }

    public function test_tanggal_terima_hgl_tidak_boleh_di_masa_depan(): void
    {
        $id = $this->actingAs($this->gudangUser)->postJson('/api/pengolahan-gabah', ['gudang_id' => $this->gudang->id])->json('data.id');

        $this->patchJson("/api/pengolahan-gabah/{$id}/hgl", [
            'tanggal_terima' => now()->addDay()->toDateString(), 'hgl_kg' => 7800, 'estimasi_gabah_kg' => 20800,
            'plat_mobil' => 'B 1 ZY', 'supir' => 'CANDRA', 'makloon_user_id' => $this->makloon->id,
        ])->assertStatus(422)->assertJsonValidationErrors('tanggal_terima');
    }

    public function test_draft_baru_masuk_kategori_perlu_tindakan_pembuatnya(): void
    {
        $id = $this->actingAs($this->gudangUser)->postJson('/api/pengolahan-gabah', ['gudang_id' => $this->gudang->id])
            ->assertCreated()
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.current_stage', 'gudang')
            ->json('data.id');

        $this->getJson('/api/pengolahan-gabah?kategori=perlu_tindakan')->assertOk()->assertJsonPath('data.0.id', $id);
        $this->getJson('/api/pengolahan-gabah?status=draft')->assertOk()->assertJsonPath('data.0.id', $id);
        $this->actingAs($this->ubj)->getJson('/api/pengolahan-gabah?kategori=perlu_tindakan')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_tolak_menyimpan_alasan_pelaku_dan_waktu_lalu_tampil_di_detail(): void
    {
        $id = $this->buatGdg();
        $this->travelTo(now()->setTime(10, 15));

        $this->actingAs($this->ubj)->postJson("/api/pengolahan-gabah/{$id}/tolak", ['alasan' => '   '])
            ->assertStatus(422)->assertJsonValidationErrors('alasan');
        $this->actingAs($this->ubj)->postJson("/api/pengolahan-gabah/{$id}/tolak", ['alasan' => 'Berat HGL tidak sesuai nota'])
            ->assertOk()
            ->assertJsonPath('data.current_stage', 'gudang')
            ->assertJsonPath('data.status', 'ditolak');

        $this->assertDatabaseHas('riwayat_penolakan', [
            'pengolahan_gabah_id' => $id,
            'tahap' => 'ub_jastasma',
            'catatan' => 'Berat HGL tidak sesuai nota',
            'ditolak_oleh' => $this->ubj->id,
            'ditolak_pada' => now()->toDateTimeString(),
        ]);
        $this->assertDatabaseHas('audit_logs', ['pengolahan_gabah_id' => $id, 'aksi' => 'tolak_pengolahan_gabah', 'user_id' => $this->ubj->id]);

        $this->actingAs($this->gudangUser)->getJson("/api/pengolahan-gabah/{$id}")
            ->assertOk()
            ->assertJsonPath('data.riwayat_penolakan.0.catatan', 'Berat HGL tidak sesuai nota')
            ->assertJsonPath('data.riwayat_penolakan.0.ditolak_oleh', $this->ubj->username)
            ->assertJsonPath('data.penolakan_terakhir.ditolak_oleh.id', $this->ubj->id);
    }

    public function test_terima_ganda_ditolak_dan_nomor_out_hanya_terbit_sekali(): void
    {
        $id = $this->sampaiPengadaan();

        $this->actingAs($this->pengadaan)->postJson("/api/pengolahan-gabah/{$id}/terima", ['tanggal_out' => '2026-11-28'])
            ->assertOk()->assertJsonPath('data.status', 'selesai');
        $noOut = PengolahanGabah::find($id)->no_out;

        $this->actingAs($this->pengadaan)->postJson("/api/pengolahan-gabah/{$id}/terima", ['tanggal_out' => '2026-11-28'])
            ->assertStatus(422);
        $this->actingAs($this->pengadaan)->postJson("/api/pengolahan-gabah/{$id}/tolak", ['alasan' => 'Telat menolak'])
            ->assertStatus(422);

        $this->assertSame($noOut, PengolahanGabah::find($id)->no_out);
        $this->assertSame(1, (int) DB::table('nomor_urut_transaksi')->where('skema', 'OUT')->value('urut'));
        $this->assertDatabaseCount('riwayat_penolakan', 0);
    }
}
