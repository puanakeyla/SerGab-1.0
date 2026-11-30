<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Data penerimaan HGL di gudang: estimasi gabah, plat mobil, dan supir pengantar.
 * Nullable di DB karena baris lama belum punya; wajib diisi lewat validasi API.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('data_hgl', function (Blueprint $table) {
            $table->decimal('estimasi_gabah_kg', 14, 2)->nullable()->after('hgl_kg');
            $table->string('plat_mobil', 20)->nullable()->after('estimasi_gabah_kg');
            $table->string('supir', 100)->nullable()->after('plat_mobil');
        });
    }

    public function down(): void
    {
        Schema::table('data_hgl', function (Blueprint $table) {
            $table->dropColumn(['estimasi_gabah_kg', 'plat_mobil', 'supir']);
        });
    }
};
