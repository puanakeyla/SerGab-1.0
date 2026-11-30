<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Gudang;
use App\Services\AuditLogService;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Master data Gudang (admin). Gudang aktif muncul sebagai pilihan di Pengolahan Gabah. */
class AdminGudangController extends Controller
{
    public function __construct(private AuditLogService $auditLog) {}

    public function index()
    {
        return response()->json(['data' => Gudang::query()->orderByDesc('is_active')->orderBy('nama_gudang')->get()]);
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
        $gudang->update($this->validasi($request, $gudang));
        $this->auditLog->log($request->user(), 'admin_gudang_update', null, [
            'gudang_id' => $gudang->id,
            'before' => $before,
            'after' => $gudang->only(array_keys($before)),
        ]);

        return response()->json(['data' => $gudang->fresh()]);
    }

    private function validasi(Request $request, ?Gudang $gudang = null): array
    {
        // Saat ubah, field boleh dikirim sebagian (mis. hanya is_active untuk aktif/nonaktif).
        $wajib = $gudang ? 'sometimes' : 'required';

        return $request->validate([
            'kode_gudang' => [$wajib, 'string', 'max:20', Rule::unique('gudang', 'kode_gudang')->ignore($gudang)],
            'nama_gudang' => [$wajib, 'string', 'max:150'],
            'alamat' => ['nullable', 'string', 'max:255'],
            'kabupaten' => ['nullable', 'string', 'max:100'],
            'kapasitas_kg' => ['nullable', 'numeric', 'min:0', 'max:999999999999.99'],
            'is_active' => ['sometimes', 'boolean'],
        ]);
    }
}
