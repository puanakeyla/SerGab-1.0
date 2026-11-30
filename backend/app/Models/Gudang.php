<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Gudang extends Model
{
    protected $table = 'gudang';

    protected $fillable = ['kode_gudang', 'nama_gudang', 'alamat', 'kabupaten', 'kapasitas_kg', 'is_active'];

    protected function casts(): array
    {
        return ['is_active' => 'boolean', 'kapasitas_kg' => 'decimal:2'];
    }
}
