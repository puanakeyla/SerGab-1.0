<?php

namespace App\Services;

use App\Models\JaminanMakloon;
use App\Models\Transaksi;
use Illuminate\Validation\ValidationException;

/**
 * Plafon jaminan makloon: gabah BULOG yang boleh ada di tangan makloon. Plafon berputar --
 * hanya HGL yang diterima gudang yang membukanya kembali, bukan pergantian hari.
 */
class JaminanMakloonService
{
    /** Tahap yang membawa gabah masuk ke makloon: TJP tahap Makloon, MPP tahap Makloon Terima. */
    private const TAHAP_DIGERBANG = ['TJP' => 'makloon', 'MPP' => 'makloon_terima'];

    /** @return array{gabah_masuk: float, gabah_kembali: float, gabah_ditangan: float, sisa_dapat_diinput_kg: float, melewati_batas: bool} */
    public function pantauan(int $makloonId, ?float $kapasitas): array
    {
        $masuk = (float) (NeracaGabah::gabah($makloonId)->get($makloonId)->sudah_in ?? 0);
        $kembali = (float) (NeracaGabah::pengolahan($makloonId)->get($makloonId)->estimasi ?? 0);

        return NeracaGabah::pantauan($masuk, $kembali, $kapasitas);
    }

    /**
     * Gerbang saat makloon MENGIRIM data tahap yang membawa gabah (draft tidak dicek). Wajib
     * dipanggil di dalam DB::transaction: baris jaminan dikunci supaya dua kiriman bersamaan
     * tidak bisa sama-sama lolos dan menembus plafon.
     */
    public function periksaKiriman(Transaksi $transaksi, string $tahap, ?float $kuantum): void
    {
        if ((self::TAHAP_DIGERBANG[$transaksi->skema] ?? null) !== $tahap) {
            return;
        }

        $makloonId = $transaksi->skema === 'TJP'
            ? $transaksi->dataJemputPangan()->value('makloon_user_id')
            : $transaksi->created_by;

        $jaminan = JaminanMakloon::where('makloon_user_id', $makloonId)->lockForUpdate()->first();

        if (! $jaminan) {
            throw ValidationException::withMessages([
                'jaminan' => ['Jaminan makloon belum diatur Operasi. Hubungi Operasi sebelum mengirim data.'],
            ]);
        }

        $ditangan = $this->pantauan((int) $makloonId, $jaminan->kapasitas_total_kg)['gabah_ditangan'];

        if ($ditangan + (float) $kuantum > $jaminan->kapasitas_total_kg) {
            $sisa = max(0, $jaminan->kapasitas_total_kg - $ditangan);
            throw ValidationException::withMessages([
                'kuantum_bongkar' => ['Kiriman anda ditolak, stok olah belum diterima gudang. Sisa kapasitas '
                    .number_format($sisa, 0, ',', '.').' kg.'],
            ]);
        }
    }
}
