<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\MoResource;
use App\Http\Resources\PengolahanGabahResource;
use App\Models\Mo;
use App\Services\PengolahanGabah\PengolahanStageService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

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

    /** Daftar MO untuk Operasi, Pengadaan, dan Admin; terbaru dulu. */
    public function index(Request $request)
    {
        $validated = $request->validate([
            'status' => ['sometimes', Rule::in(['draft', 'menunggu_review', 'ditolak', 'selesai', 'dibatalkan'])],
            'q' => ['sometimes', 'string', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);

        $query = Mo::query()->with(MoResource::RELASI)
            ->when(isset($validated['status']), fn (Builder $q) => $q->where('status', $validated['status']))
            ->when(isset($validated['q']), function (Builder $q) use ($validated) {
                $like = '%'.str_replace(['%', '_'], ['\\%', '\\_'], trim($validated['q'])).'%';
                $q->where(fn (Builder $cari) => $cari->where('no_mo', 'like', $like)
                    ->orWhere('no_out', 'like', $like)
                    ->orWhereHas('makloon', fn (Builder $m) => $m->where('nama_maklon', 'like', $like)));
            })
            ->latest('id');

        return MoResource::collection($query->paginate(20));
    }

    public function show(Mo $mo)
    {
        return new MoResource($mo);
    }

    public function tolak(Request $request, Mo $mo)
    {
        $validated = $request->validate(['alasan' => ['required', 'string', 'min:5', 'max:500']]);

        return new MoResource($this->stages->tolakMo($mo, $request->user(), $validated['alasan']));
    }

    public function batalkan(Request $request, Mo $mo)
    {
        return new MoResource($this->stages->batalkanMo($mo, $request->user()));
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
        $validated = $request->validate([
            'no_tm_ada' => ['sometimes', 'nullable', 'string', 'max:50'],
            'no_tm_gudang' => ['sometimes', 'nullable', 'string', 'max:50'],
        ]);

        return new MoResource($this->stages->kirimMo($mo, $request->user(), $validated));
    }
}
