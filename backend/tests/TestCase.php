<?php

namespace Tests;

use App\Models\JaminanMakloon;
use App\Models\User;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    /**
     * Kiriman makloon ditolak bila jaminannya belum diatur Operasi. Supaya tes alur lain tidak
     * perlu mengurusnya, setiap user makloon tes otomatis diberi plafon yang tak akan tercapai.
     * Tes plafon jaminan sendiri mematikannya.
     */
    protected bool $jaminanOtomatis = true;

    protected function setUp(): void
    {
        parent::setUp();

        if ($this->jaminanOtomatis) {
            User::created(function (User $user) {
                if ($user->role?->nama_role === 'makloon') {
                    JaminanMakloon::create(['makloon_user_id' => $user->id, 'kapasitas_total_kg' => 1e11]);
                }
            });
        }
    }
}
