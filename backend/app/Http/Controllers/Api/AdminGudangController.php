<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Gudang;
use App\Models\PengolahanGabah;
use App\Services\AuditLogService;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Master data Gudang (admin). Gudang aktif muncul sebagai pilihan di Pengolahan Gabah. */
class AdminGudangController extends Controller
{
    public function __construct(private AuditLogService $auditLog) {}

    public function index(Request $request)
    {
        $request->validate(['aktif' => ['sometimes', 'boolean']]);

        return response()->json(['data' => Gudang::query()
            ->when($request->has('aktif'), fn ($q) => $q->where('is_active', $request->boolean('aktif')))
            ->orderByDesc('is_active')
            ->orderBy('nama_gudang')
            ->get()]);
    }

    public function show(Gudang $gudang)
    {
        return response()->json(['data' => $gudang]);
    }

    public function store(Request $request)
    {
        $gudang = Gudang::create($this->validasi($request));
        $this->auditLog->log($request->user(), 'admin_gudang_create', null, ['gudang_id' => $gudang->id, 'kode_gudang' => $gudang->kode_gudang]);

        return response()->json(['data' => $gudang->fresh()], 201);
    }

    public function update(Request $request, Gudang $gudang)
    {
        $before = $gudang->only(['kode_gudang', 'nama_gudang', 'alamat', 'kabupaten', 'kapasitas_kg', 'is_active']);
        // Nonaktif hanya menyembunyikan gudang dari pilihan Pengolahan baru; data lama tetap utuh.
        $gudang->update($this->validasi($request, $gudang));
        $this->auditLog->log($request->user(), 'admin_gudang_update', null, [
            'gudang_id' => $gudang->id,
            'before' => $before,
            'after' => $gudang->only(array_keys($before)),
        ]);

        return response()->json(['data' => $gudang->fresh()]);
    }

    /** Hapus hanya bila belum pernah dipakai; yang sudah dipakai cukup dinonaktifkan. */
    public function destroy(Request $request, Gudang $gudang)
    {
        if (PengolahanGabah::where('gudang_id', $gudang->id)->exists()) {
            throw ValidationException::withMessages(['gudang' => ['Gudang sudah dipakai data pengolahan. Nonaktifkan saja.']]);
        }

        $gudang->delete();
        $this->auditLog->log($request->user(), 'admin_gudang_delete', null, ['gudang_id' => $gudang->id, 'kode_gudang' => $gudang->kode_gudang]);

        return response()->noContent();
    }

    private function validasi(Request $request, ?Gudang $gudang = null): array
    {
        // Saat ubah, field boleh dikirim sebagian (mis. hanya is_active untuk aktif/nonaktif).
        $wajib = $gudang ? 'sometimes' : 'required';

        // Kode disimpan huruf besar tanpa spasi tepi, jadi "gd-01" dan "GD-01" dianggap sama.
        if (is_string($request->input('kode_gudang'))) {
            $request->merge(['kode_gudang' => strtoupper(trim($request->input('kode_gudang')))]);
        }

        return $request->validate([
            'kode_gudang' => [$wajib, 'string', 'max:20', 'regex:/^[A-Z0-9][A-Z0-9-]*$/', Rule::unique('gudang', 'kode_gudang')->ignore($gudang)],
            'nama_gudang' => [$wajib, 'string', 'max:150'],
            'alamat' => ['nullable', 'string', 'max:255'],
            'kabupaten' => ['nullable', 'string', 'max:100'],
            'kapasitas_kg' => ['nullable', 'numeric', 'min:0', 'max:999999999999.99'],
            'is_active' => ['sometimes', 'boolean'],
        ], [
            'kode_gudang.regex' => 'Kode gudang hanya boleh huruf, angka, dan tanda hubung (-).',
            'kode_gudang.unique' => 'Kode gudang sudah dipakai.',
        ]);
    }
}
