<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Alur terima/tolak/kunci Pengolahan Gabah, sama dengan pola TJP/MPP:
 * - data_hgl / data_lhpk dikunci (locked_at, locked_by) saat tahap berikutnya menekan Terima.
 * - Pengadaan menerima pengolahan dengan tanggal OUT; Nomor OUT diterbitkan sistem
 *   (format OUT/{tahun}/{urut 5 digit}, counter tahunan di nomor_urut_transaksi skema OUT).
 */
return new class extends Migration
{
    public function up(): void
    {
        foreach (['data_hgl', 'data_lhpk'] as $tabel) {
            Schema::table($tabel, function (Blueprint $table) {
                $table->timestamp('locked_at')->nullable();
                $table->foreignId('locked_by')->nullable()->constrained('users');
            });
        }

        Schema::table('pengolahan_gabah', function (Blueprint $table) {
            $table->string('no_out', 50)->nullable()->unique()->after('mo_id');
            $table->date('tanggal_out')->nullable()->after('no_out');
        });

        Schema::table('nomor_urut_transaksi', function (Blueprint $table) {
            $table->enum('skema', ['TJP', 'MPP', 'GDG', 'UBJ', 'OUT'])->change();
        });
    }

    public function down(): void
    {
        DB::table('nomor_urut_transaksi')->where('skema', 'OUT')->delete();
        Schema::table('nomor_urut_transaksi', function (Blueprint $table) {
            $table->enum('skema', ['TJP', 'MPP', 'GDG', 'UBJ'])->change();
        });

        Schema::table('pengolahan_gabah', function (Blueprint $table) {
            $table->dropUnique(['no_out']);
            $table->dropColumn(['no_out', 'tanggal_out']);
        });

        foreach (['data_hgl', 'data_lhpk'] as $tabel) {
            Schema::table($tabel, function (Blueprint $table) {
                $table->dropConstrainedForeignId('locked_by');
                $table->dropColumn('locked_at');
            });
        }
    }
};
