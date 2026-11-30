<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Pengolahan dibuat seperti transaksi TJP/MPP: pilih gudang → nomor terbit dengan status
 * `draft` → form tahap pertama (termasuk Makloon) diisi di halaman detail lalu dikirim.
 * Karena itu Makloon baru diketahui saat tahap pertama dikirim.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pengolahan_gabah', function (Blueprint $table) {
            $table->enum('status', ['draft', 'menunggu_review', 'ditolak', 'selesai', 'dibatalkan'])->default('draft')->change();
            $table->foreignId('makloon_user_id')->nullable()->change();
        });
    }

    public function down(): void
    {
        DB::table('pengolahan_gabah')->where('status', 'draft')->update(['status' => 'dibatalkan']);
        Schema::table('pengolahan_gabah', function (Blueprint $table) {
            $table->enum('status', ['menunggu_review', 'ditolak', 'selesai', 'dibatalkan'])->default('menunggu_review')->change();
        });
    }
};
