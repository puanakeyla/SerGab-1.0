<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class PengolahanGabah extends Model
{
    protected $table = 'pengolahan_gabah';

    protected $fillable = [
        'no_pengolahan',
        'alur',
        'current_stage',
        'status',
        'makloon_user_id',
        'gudang_id',
        'mo_id',
        'no_out',
        'tanggal_out',
        'locked_at',
        'created_by',
    ];

    protected function casts(): array
    {
        return ['locked_at' => 'datetime', 'tanggal_out' => 'date'];
    }

    public function makloon(): BelongsTo
    {
        return $this->belongsTo(User::class, 'makloon_user_id');
    }

    public function gudang(): BelongsTo
    {
        return $this->belongsTo(Gudang::class);
    }

    public function mo(): BelongsTo
    {
        return $this->belongsTo(Mo::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function hgl(): HasOne
    {
        return $this->hasOne(DataHgl::class);
    }

    public function lhpk(): HasOne
    {
        return $this->hasOne(DataLhpk::class);
    }

    public function riwayatPenolakan(): HasMany
    {
        return $this->hasMany(RiwayatPenolakan::class, 'pengolahan_gabah_id')->orderBy('ditolak_pada');
    }
}
