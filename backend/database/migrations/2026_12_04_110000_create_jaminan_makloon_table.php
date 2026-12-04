<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Jaminan & kapasitas makloon jadi plafon tunggal: satu baris per makloon, diatur Operasi,
 * simpan ulang menimpa (riwayat ada di audit log). Hanya kapasitas_total_kg yang dihitung;
 * bentuk & nilai jaminan sekadar catatan.
 *
 * Menggantikan struktur per-periode (berlaku_mulai/sampai) dari 2026_11_26_100000 yang belum
 * pernah dipakai kode mana pun. Migrasi menolak jalan bila tabel lama ternyata berisi data,
 * supaya tidak ada jaminan yang hilang diam-diam.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('jaminan_makloon') && DB::table('jaminan_makloon')->exists()) {
            throw new RuntimeException('Tabel jaminan_makloon lama berisi data; pindahkan manual sebelum migrasi.');
        }

        Schema::dropIfExists('jaminan_makloon');

        Schema::create('jaminan_makloon', function (Blueprint $table) {
            $table->id();
            $table->foreignId('makloon_user_id')->unique()->constrained('users')->cascadeOnDelete();
            $table->string('bentuk_jaminan')->nullable();
            $table->decimal('jaminan_rp', 16, 2)->default(0);
            $table->decimal('kapasitas_total_kg', 14, 2);
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('jaminan_makloon');

        Schema::create('jaminan_makloon', function (Blueprint $table) {
            $table->id();
            $table->foreignId('makloon_user_id')->constrained('users')->cascadeOnDelete();
            $table->decimal('nilai_jaminan', 16, 2);
            $table->decimal('kapasitas_kg', 14, 2);
            $table->date('berlaku_mulai');
            $table->date('berlaku_sampai')->nullable();
            $table->foreignId('created_by')->constrained('users');
            $table->timestamps();

            $table->index(['makloon_user_id', 'berlaku_mulai']);
        });
    }
};
