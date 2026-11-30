<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Form penerimaan HGL disederhanakan: No. nota timbang, jumlah karung, dan keterangan tidak
 * dipakai lagi. Bukti timbang tetap ada lewat foto nota timbang (media koleksi foto_nota_timbang).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('data_hgl', function (Blueprint $table) {
            $table->dropColumn(['no_nota_timbang', 'jumlah_karung', 'keterangan']);
        });
    }

    public function down(): void
    {
        Schema::table('data_hgl', function (Blueprint $table) {
            $table->string('no_nota_timbang', 50)->nullable()->after('pengolahan_gabah_id');
            $table->unsignedInteger('jumlah_karung')->nullable()->after('supir');
            $table->text('keterangan')->nullable()->after('jumlah_karung');
        });
    }
};
