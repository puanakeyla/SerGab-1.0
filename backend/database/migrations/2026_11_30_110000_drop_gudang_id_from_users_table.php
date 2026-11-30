<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Petugas Gudang tidak lagi terikat ke satu gudang: gudang dipilih per pengolahan dari master
 * Data Gudang, dan semua petugas Gudang bisa mengakses semua gudang. Kolom penugasan dibuang.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropConstrainedForeignId('gudang_id');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->foreignId('gudang_id')->nullable()->after('nama_maklon')->constrained('gudang')->nullOnDelete();
        });
    }
};
