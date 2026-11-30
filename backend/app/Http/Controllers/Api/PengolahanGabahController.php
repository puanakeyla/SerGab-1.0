<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\PengolahanGabahResource;
use App\Models\Gudang;
use App\Models\PengolahanGabah;
use App\Services\PengolahanGabah\PengolahanStageService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\URL;
use Illuminate\Validation\Rule;

class PengolahanGabahController extends Controller
{
    public function __construct(private PengolahanStageService $stages) {}

    public function index(Request $request)
    {
        $validated = $request->validate([
            'alur' => ['sometimes', Rule::in(['GDG', 'UBJ'])],
            'status' => ['sometimes', Rule::in(['menunggu_review', 'ditolak', 'selesai', 'dibatalkan'])],
            'current_stage' => ['sometimes', Rule::in(['gudang', 'ub_jastasma', 'operasi', 'pengadaan', 'selesai'])],
            'kategori' => ['sometimes', Rule::in(['perlu_tindakan', 'diproses', 'selesai', 'ditolak'])],
            'makloon_user_id' => ['sometimes', 'integer'],
            'gudang_id' => ['sometimes', 'integer'],
            'tanggal_dari' => ['sometimes', 'date'],
            'tanggal_sampai' => ['sometimes', 'date', 'after_or_equal:tanggal_dari'],
            'q' => ['sometimes', 'string', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ]);

        $query = $this->stages->queryUntuk($request->user())
            ->when(isset($validated['alur']), fn (Builder $q) => $q->where('alur', $validated['alur']))
            ->when(isset($validated['status']), fn (Builder $q) => $q->where('status', $validated['status']))
            ->when(isset($validated['current_stage']), fn (Builder $q) => $q->where('current_stage', $validated['current_stage']))
            ->when(isset($validated['makloon_user_id']), fn (Builder $q) => $q->where('makloon_user_id', $validated['makloon_user_id']))
            ->when(isset($validated['gudang_id']) && $request->user()->role->nama_role !== 'gudang', fn (Builder $q) => $q->where('gudang_id', $validated['gudang_id']))
            ->when(isset($validated['kategori']), function (Builder $q) use ($validated, $request) {
                $role = $request->user()->role->nama_role;
                match ($validated['kategori']) {
                    'perlu_tindakan' => $q->where('current_stage', $role)->where('status', 'menunggu_review'),
                    'diproses' => $q->where('status', 'menunggu_review')->where('current_stage', '!=', $role),
                    'selesai' => $q->where('status', 'selesai'),
                    'ditolak' => $q->where('status', 'ditolak'),
                };
            })
            ->when(isset($validated['tanggal_dari']), fn (Builder $q) => $q->whereDate('created_at', '>=', $validated['tanggal_dari']))
            ->when(isset($validated['tanggal_sampai']), fn (Builder $q) => $q->whereDate('created_at', '<=', $validated['tanggal_sampai']))
            ->when(isset($validated['q']), function (Builder $q) use ($validated) {
                $like = '%'.str_replace(['%', '_'], ['\\%', '\\_'], trim($validated['q'])).'%';
                $q->where(fn (Builder $search) => $search
                    ->where('no_pengolahan', 'like', $like)
                    ->orWhereHas('hgl', fn (Builder $hgl) => $hgl->where('no_nota_timbang', 'like', $like))
                    ->orWhereHas('lhpk', fn (Builder $lhpk) => $lhpk->where('no_lhpk', 'like', $like)));
            })
            ->latest('id');

        return PengolahanGabahResource::collection($query->paginate($validated['per_page'] ?? 20));
    }

    public function show(Request $request, int $id)
    {
        $pengolahan = $this->stages->queryUntuk($request->user())
            ->with('riwayatPenolakan.penolak:id,username')
            ->findOrFail($id);

        return new PengolahanGabahResource($pengolahan);
    }

    public function store(Request $request)
    {
        $role = $request->user()->role->nama_role;
        $roleFields = $role === 'gudang'
            ? [
                'no_nota_timbang' => ['required', 'string', 'max:50'],
                'tanggal_terima' => ['required', 'date'],
                'hgl_kg' => ['required', 'numeric', 'gt:0', 'max:999999999999.99'],
                'jumlah_karung' => ['nullable', 'integer', 'min:0', 'max:4294967295'],
                'keterangan' => ['nullable', 'string', 'max:5000'],
            ]
            : [
                'gudang_id' => ['required', 'integer', 'exists:gudang,id'],
                'no_lhpk' => ['required', 'string', 'max:50', 'unique:data_lhpk,no_lhpk'],
                'tanggal_lhpk' => ['required', 'date'],
                'kuantum_olah_kg' => ['required', 'numeric', 'gt:0', 'max:999999999999.99'],
                'ka1' => ['nullable', 'numeric', 'between:0,100'],
                'ka2' => ['nullable', 'numeric', 'between:0,100'],
                'ka3' => ['nullable', 'numeric', 'between:0,100'],
                'broken_kg' => ['nullable', 'numeric', 'min:0', 'max:999999999999.99'],
                'menir_kg' => ['nullable', 'numeric', 'min:0', 'max:999999999999.99'],
                'katul_kg' => ['nullable', 'numeric', 'min:0', 'max:999999999999.99'],
            ];
        $validated = $request->validate([
            'makloon_user_id' => ['required', 'integer', 'exists:users,id'],
            ...$roleFields,
        ]);

        return response()->json([
            'data' => new PengolahanGabahResource($this->stages->buat($request->user(), $validated)),
        ], 201);
    }

    public function hgl(Request $request, PengolahanGabah $pengolahanGabah)
    {
        $validated = $request->validate([
            'no_nota_timbang' => ['required', 'string', 'max:50'],
            'tanggal_terima' => ['required', 'date'],
            'hgl_kg' => ['required', 'numeric', 'gt:0', 'max:999999999999.99'],
            'jumlah_karung' => ['nullable', 'integer', 'min:0', 'max:4294967295'],
            'keterangan' => ['nullable', 'string', 'max:5000'],
        ]);

        return new PengolahanGabahResource($this->stages->kirimData($pengolahanGabah, $request->user(), 'hgl', $validated));
    }

    public function lhpk(Request $request, PengolahanGabah $pengolahanGabah)
    {
        $validated = $request->validate([
            'no_lhpk' => ['required', 'string', 'max:50', Rule::unique('data_lhpk', 'no_lhpk')->ignore($pengolahanGabah->lhpk?->id)],
            'tanggal_lhpk' => ['required', 'date'],
            'kuantum_olah_kg' => ['required', 'numeric', 'gt:0', 'max:999999999999.99'],
            'ka1' => ['nullable', 'numeric', 'between:0,100'],
            'ka2' => ['nullable', 'numeric', 'between:0,100'],
            'ka3' => ['nullable', 'numeric', 'between:0,100'],
            'broken_kg' => ['nullable', 'numeric', 'min:0', 'max:999999999999.99'],
            'menir_kg' => ['nullable', 'numeric', 'min:0', 'max:999999999999.99'],
            'katul_kg' => ['nullable', 'numeric', 'min:0', 'max:999999999999.99'],
        ]);

        return new PengolahanGabahResource($this->stages->kirimData($pengolahanGabah, $request->user(), 'lhpk', $validated));
    }

    public function tolak(Request $request, PengolahanGabah $pengolahanGabah)
    {
        $validated = $request->validate(['alasan' => ['required', 'string', 'min:5', 'max:500']]);

        return new PengolahanGabahResource($this->stages->tolak($pengolahanGabah, $request->user(), $validated['alasan']));
    }

    public function foto(Request $request, PengolahanGabah $pengolahanGabah)
    {
        $validated = $request->validate([
            'jenis_foto' => ['required', Rule::in(['foto_nota_timbang', 'foto_lhpk'])],
            'foto' => ['required', 'file', 'mimes:jpeg,png', 'max:5120'],
        ]);
        $role = $request->user()->role->nama_role;
        $collection = match ($role) {
            'gudang' => 'foto_nota_timbang',
            'ub_jastasma' => 'foto_lhpk',
            default => abort(403),
        };
        abort_unless($collection === $validated['jenis_foto'], 403);
        $this->stages->assertGudangScope($pengolahanGabah, $request->user());
        abort_unless($pengolahanGabah->mo_id === null && $pengolahanGabah->locked_at === null, 422, 'Data tahap ini sudah terkunci.');

        $model = $collection === 'foto_nota_timbang' ? $pengolahanGabah->hgl : $pengolahanGabah->lhpk;
        abort_unless($model !== null && (
            (int) $pengolahanGabah->created_by === (int) $request->user()->id
            || (int) $model->submitted_by === (int) $request->user()->id
            || $pengolahanGabah->current_stage === $role
        ), 403);
        $media = $model->addMediaFromRequest('foto')->toMediaCollection($collection);
        $url = fn (?string $conversion = null) => URL::temporarySignedRoute('foto.stream', now()->addMinutes(5), array_filter([
            'media' => $media->id,
            'conversion' => $conversion,
        ]));

        return response()->json(['data' => [
            'jenis' => $collection,
            'url' => $url(),
            'thumb_url' => $url('thumb'),
        ]], 201);
    }

    public function gudangOptions()
    {
        return response()->json([
            'data' => Gudang::query()->where('is_active', true)->orderBy('nama_gudang')->get(['id', 'kode_gudang', 'nama_gudang']),
        ]);
    }
}
