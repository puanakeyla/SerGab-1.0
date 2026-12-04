<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\JaminanMakloon;
use App\Models\User;
use App\Services\AuditLogService;
use App\Services\JaminanMakloonService;
use App\Services\NeracaGabah;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Jaminan & kapasitas total makloon (plafon gabah di tangan). Diatur Operasi. */
class JaminanMakloonController extends Controller
{
    public function __construct(private JaminanMakloonService $service, private AuditLogService $auditLog)
    {
    }

    /** Operasi: semua makloon aktif + jaminan + pantauan plafon. */
    public function index(Request $request)
    {
        $makloon = User::query()
            ->whereHas('role', fn ($q) => $q->where('nama_role', 'makloon'))
            ->where('is_active', true)
            ->when($request->string('q')->toString(), fn ($q, $cari) => $q->where(fn ($w) => $w
                ->where('nama_maklon', 'like', "%{$cari}%")
                ->orWhere('username', 'like', "%{$cari}%")))
            ->orderBy('kabupaten')->orderBy('kecamatan')->orderBy('nama_maklon')
            ->get(['id', 'nama_maklon', 'username', 'kecamatan', 'kabupaten']);

        // Agregat sekali untuk semua makloon, bukan satu query per baris.
        $gabah = NeracaGabah::gabah();
        $olah = NeracaGabah::pengolahan();
        $jaminan = JaminanMakloon::whereIn('makloon_user_id', $makloon->pluck('id'))->get()->keyBy('makloon_user_id');

        $data = $makloon->map(function (User $u) use ($gabah, $olah, $jaminan) {
            $j = $jaminan->get($u->id);

            return [
                'makloon_user_id' => $u->id,
                'nama_maklon' => $u->nama_maklon,
                'username' => $u->username,
                'kecamatan' => $u->kecamatan,
                'kabupaten' => $u->kabupaten,
                'jaminan' => $j ? $this->jaminanData($j) : null,
                'pantauan' => NeracaGabah::pantauan(
                    (float) ($gabah->get($u->id)->sudah_in ?? 0),
                    (float) ($olah->get($u->id)->estimasi ?? 0),
                    $j?->kapasitas_total_kg,
                ),
            ];
        });

        return response()->json(['data' => $data]);
    }

    /** Operasi: atur jaminan satu makloon. Satu jaminan per makloon -- simpan ulang menimpa. */
    public function store(Request $request)
    {
        $validated = $request->validate([
            'makloon_user_id' => ['required', 'integer', Rule::exists('users', 'id')->where(fn ($q) => $q
                ->whereIn('role_id', fn ($r) => $r->select('id')->from('roles')->where('nama_role', 'makloon')))],
            'bentuk_jaminan' => ['nullable', 'string', 'max:255'],
            'jaminan_rp' => ['required', 'numeric', 'min:0', 'max:99999999999999.99'],
            'kapasitas_total_kg' => ['required', 'numeric', 'gt:0', 'max:999999999999.99'],
        ]);

        $lama = JaminanMakloon::where('makloon_user_id', $validated['makloon_user_id'])->first();

        $jaminan = JaminanMakloon::updateOrCreate(
            ['makloon_user_id' => $validated['makloon_user_id']],
            $validated + ['updated_by' => $request->user()->id],
        );

        $this->auditLog->log($request->user(), $lama ? 'jaminan_makloon_update' : 'jaminan_makloon_create', null, [
            'makloon_user_id' => $jaminan->makloon_user_id,
            'sebelum' => $lama ? $this->jaminanData($lama) : null,
            'sesudah' => $this->jaminanData($jaminan),
        ]);

        return response()->json(['data' => $this->jaminanData($jaminan)], $lama ? 200 : 201);
    }

    /**
     * Makloon: panel baca-saja jaminannya sendiri. Sengaja tanpa parameter ID supaya makloon
     * tidak bisa mengintip plafon makloon lain.
     */
    public function saya(Request $request)
    {
        $id = $request->user()->id;
        $jaminan = JaminanMakloon::where('makloon_user_id', $id)->first();
        $p = $this->service->pantauan($id, $jaminan?->kapasitas_total_kg);

        return response()->json(['data' => $jaminan ? [
            'bentuk_jaminan' => $jaminan->bentuk_jaminan,
            'jaminan_rp' => $jaminan->jaminan_rp,
            'kapasitas_total_kg' => $jaminan->kapasitas_total_kg,
            'gabah_masuk_kg' => $p['gabah_masuk'],
            'gabah_kembali_kg' => $p['gabah_kembali'],
            'gabah_ditangan_kg' => $p['gabah_ditangan'],
            'sisa_dapat_diinput_kg' => $p['sisa_dapat_diinput_kg'],
        ] : null]);
    }

    private function jaminanData(JaminanMakloon $j): array
    {
        return [
            'id' => $j->id,
            'bentuk_jaminan' => $j->bentuk_jaminan,
            'jaminan_rp' => (float) $j->jaminan_rp,
            'kapasitas_total_kg' => (float) $j->kapasitas_total_kg,
        ];
    }
}
