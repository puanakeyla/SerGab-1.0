<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Spatie\MediaLibrary\HasMedia;
use Spatie\MediaLibrary\InteractsWithMedia;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

class DataLhpk extends Model implements HasMedia
{
    use InteractsWithMedia;

    protected $table = 'data_lhpk';

    protected $fillable = [
        'pengolahan_gabah_id',
        'no_lhpk',
        'tanggal_lhpk',
        'kuantum_olah_kg',
        'ka1',
        'ka2',
        'ka3',
        'broken_kg',
        'menir_kg',
        'katul_kg',
        'reject_kg',
        'submitted_by',
        'locked_at',
        'locked_by',
    ];

    protected function casts(): array
    {
        return [
            'tanggal_lhpk' => 'date',
            'locked_at' => 'datetime',
            'kuantum_olah_kg' => 'decimal:2',
            'ka1' => 'decimal:2',
            'ka2' => 'decimal:2',
            'ka3' => 'decimal:2',
            'broken_kg' => 'decimal:2',
            'menir_kg' => 'decimal:2',
            'katul_kg' => 'decimal:2',
            'reject_kg' => 'decimal:2',
        ];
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
        $this->addMediaCollection('foto_lhpk')->singleFile()->acceptsMimeTypes(['image/jpeg', 'image/png']);
    }

    public function registerMediaConversions(?Media $media = null): void
    {
        $this->addMediaConversion('thumb')->width(300)->queued();
    }
}
