<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Move Order: gabungan beberapa pengolahan dari satu Makloon yang diteruskan Operasi ke Pengadaan. */
class Mo extends Model
{
    protected $table = 'mo';

    protected $fillable = [
        'no_mo',
        'makloon_user_id',
        'no_tm_ada',
        'no_tm_gudang',
        'current_stage',
        'status',
        'no_out',
        'tanggal_out',
        'created_by',
    ];

    protected function casts(): array
    {
        return ['tanggal_out' => 'date'];
    }

    public function makloon(): BelongsTo
    {
        return $this->belongsTo(User::class, 'makloon_user_id');
    }

    public function anggota(): HasMany
    {
        return $this->hasMany(PengolahanGabah::class, 'mo_id');
    }

    /** Penolakan Pengadaan atas MO ini; satu baris per anggota, catatannya sama. */
    public function riwayatPenolakan(): HasMany
    {
        return $this->hasMany(RiwayatPenolakan::class, 'mo_id')->orderBy('ditolak_pada');
    }
}
