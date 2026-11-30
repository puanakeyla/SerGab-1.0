<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Spatie\MediaLibrary\HasMedia;
use Spatie\MediaLibrary\InteractsWithMedia;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

class DataHgl extends Model implements HasMedia
{
    use InteractsWithMedia;

    protected $table = 'data_hgl';

    protected $fillable = [
        'pengolahan_gabah_id',
        'tanggal_terima',
        'hgl_kg',
        'estimasi_gabah_kg',
        'plat_mobil',
        'supir',
        'submitted_by',
        'locked_at',
        'locked_by',
    ];

    protected function casts(): array
    {
        return ['tanggal_terima' => 'date', 'hgl_kg' => 'decimal:2', 'estimasi_gabah_kg' => 'decimal:2', 'locked_at' => 'datetime'];
    }

    public function pengolahanGabah(): BelongsTo
    {
        return $this->belongsTo(PengolahanGabah::class);
    }

    public function submittedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'submitted_by');
    }

    public function registerMediaCollections(): void
    {
        $this->addMediaCollection('foto_nota_timbang')->singleFile()->acceptsMimeTypes(['image/jpeg', 'image/png']);
    }

    public function registerMediaConversions(?Media $media = null): void
    {
        $this->addMediaConversion('thumb')->width(300)->queued();
    }
}
