<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * "Simpan draft" Pengolahan Gabah disimpan di server (seperti TJP/MPP) supaya draft dari web
 * bisa dilanjutkan di mobile dan sebaliknya. Draft boleh belum lengkap, jadi kolom isian
 * dibuat nullable; kelengkapan tetap diwajibkan validasi API saat Kirim.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('data_hgl', function (Blueprint $table) {
            $table->date('tanggal_terima')->nullable()->change();
            $table->decimal('hgl_kg', 14, 2)->nullable()->change();
        });
        Schema::table('data_lhpk', function (Blueprint $table) {
            $table->string('no_lhpk', 50)->nullable()->change();
            $table->date('tanggal_lhpk')->nullable()->change();
            $table->decimal('kuantum_olah_kg', 14, 2)->nullable()->change();
        });
    }

    public function down(): void
    {
        // Draft yang belum lengkap tidak bisa dikembalikan ke kolom NOT NULL.
        Schema::table('data_hgl', function (Blueprint $table) {
            $table->date('tanggal_terima')->nullable(false)->change();
            $table->decimal('hgl_kg', 14, 2)->nullable(false)->change();
        });
        Schema::table('data_lhpk', function (Blueprint $table) {
            $table->string('no_lhpk', 50)->nullable(false)->change();
            $table->date('tanggal_lhpk')->nullable(false)->change();
            $table->decimal('kuantum_olah_kg', 14, 2)->nullable(false)->change();
        });
    }
};
