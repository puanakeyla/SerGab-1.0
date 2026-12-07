<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AuditLog extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = [
        'transaksi_id',
        'pengolahan_gabah_id',
        'mo_id',
        'user_id',
        'aksi',
        'detail',
    ];

    protected function casts(): array
    {
        return [
            'detail' => 'array',
            'created_at' => 'datetime',
        ];
    }

    public function transaksi(): BelongsTo
    {
        return $this->belongsTo(Transaksi::class, 'transaksi_id', 'id_transaksi');
    }

    public function pengolahanGabah(): BelongsTo
    {
        return $this->belongsTo(PengolahanGabah::class);
    }

    public function mo(): BelongsTo
    {
        return $this->belongsTo(Mo::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
