<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\MoResource;
use App\Http\Resources\PengolahanGabahResource;
use App\Models\Mo;
use App\Services\PengolahanGabah\PengolahanStageService;
use Illuminate\Http\Request;

/** Penggabungan pengolahan jadi MO oleh Operasi (KF-04, kontrak API 3.3 #10, #13, #17). */
class MoController extends Controller
{
    public function __construct(private PengolahanStageService $stages) {}

    /** Pengolahan dari Makloon yang sama yang masih bisa digabung ke MO. */
    public function kandidat(Request $request)
    {
        $validated = $request->validate(['makloon_user_id' => ['required', 'integer']]);

        return PengolahanGabahResource::collection(
            $this->stages->kandidatMo($this->stages->queryUntuk($request->user()), $validated['makloon_user_id'])->latest('id')->get()
        );
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'no_mo' => ['required', 'string', 'max:50', 'unique:mo,no_mo'],
            'makloon_user_id' => ['required', 'integer', 'exists:users,id'],
            'no_tm_ada' => ['nullable', 'string', 'max:50'],
            'no_tm_gudang' => ['nullable', 'string', 'max:50'],
            'pengolahan_gabah_ids' => ['required', 'array', 'min:1', 'max:100'],
            'pengolahan_gabah_ids.*' => ['integer', 'distinct'],
        ], ['no_mo.unique' => 'Nomor MO sudah digunakan.']);

        return response()->json(['data' => new MoResource($this->stages->buatMo($request->user(), $validated))], 201);
    }

    public function show(Mo $mo)
    {
        return new MoResource($mo);
    }

    public function terima(Request $request, Mo $mo)
    {
        $validated = $request->validate([
            // Kosong = Nomor OUT diterbitkan sistem; diisi = nomor manual dari petugas.
            'no_out' => ['nullable', 'string', 'max:50', 'unique:mo,no_out'],
            'tanggal_out' => ['required', 'date', 'before_or_equal:today'],
        ], ['no_out.unique' => 'Nomor OUT sudah digunakan.']);

        return new MoResource($this->stages->terimaMo($mo, $request->user(), $validated['no_out'] ?? null, $validated['tanggal_out']));
    }

    public function kirim(Request $request, Mo $mo)
    {
        return new MoResource($this->stages->kirimMo($mo, $request->user()));
    }
}
