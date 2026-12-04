<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Reject hasil olah (kg) dari LHPK UB Jastasma, dibutuhkan kolom "Reject" di Neraca Gabah per
 * Makloon (KF-07). Nullable seperti broken/menir/katul: LHPK lama belum punya angkanya.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('data_lhpk', function (Blueprint $table) {
            $table->decimal('reject_kg', 14, 2)->nullable()->after('katul_kg');
        });
    }

    public function down(): void
    {
        Schema::table('data_lhpk', function (Blueprint $table) {
            $table->dropColumn('reject_kg');
        });
    }
};
