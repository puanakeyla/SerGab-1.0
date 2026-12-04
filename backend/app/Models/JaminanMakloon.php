<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class JaminanMakloon extends Model
{
    protected $table = 'jaminan_makloon';

    protected $fillable = ['makloon_user_id', 'bentuk_jaminan', 'jaminan_rp', 'kapasitas_total_kg', 'updated_by'];

    protected function casts(): array
    {
        return ['jaminan_rp' => 'float', 'kapasitas_total_kg' => 'float'];
    }

    public function makloon(): BelongsTo
    {
        return $this->belongsTo(User::class, 'makloon_user_id');
    }
}
