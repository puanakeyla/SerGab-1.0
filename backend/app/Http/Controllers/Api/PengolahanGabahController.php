<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\PengolahanGabahResource;
use App\Models\AuditLog;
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

    private const KERJAAN = ['periksa', 'isi', 'draft', 'ditolak'];

    public function index(Request $request)
    {
        $validated = $request->validate([
            'alur' => ['sometimes', Rule::in(['GDG', 'UBJ'])],
            'status' => ['sometimes', Rule::in(['draft', 'menunggu_review', 'ditolak', 'selesai', 'dibatalkan'])],
            'current_stage' => ['sometimes', Rule::in(['gudang', 'ub_jastasma', 'operasi', 'pengadaan', 'selesai'])],
            'kategori' => ['sometimes', Rule::in(['perlu_tindakan', 'diproses', 'selesai', 'ditolak'])],
            'kerjaan' => ['sometimes', Rule::in(self::KERJAAN)],
            'giliran' => ['sometimes', 'boolean'],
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
            ->when(isset($validated['gudang_id']), fn (Builder $q) => $q->where('gudang_id', $validated['gudang_id']))
            ->when(isset($validated['kategori']), function (Builder $q) use ($validated, $request) {
                $role = $request->user()->role->nama_role;
                match ($validated['kategori']) {
                    // Draft yang baru dibuat juga pekerjaan pembuatnya (belum dikirim).
                    'perlu_tindakan' => $q->where('current_stage', $role)->whereIn('status', ['draft', 'menunggu_review']),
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
                    ->orWhereHas('makloon', fn (Builder $m) => $m->where('nama_maklon', 'like', $like))
                    ->orWhereHas('lhpk', fn (Builder $lhpk) => $lhpk->where('no_lhpk', 'like', $like)));
            })
            // Admin tidak punya tahap di alur: "Hanya giliran saya" (default aktif di web & mobile)
            // diabaikan supaya daftarnya tidak selalu kosong.
            ->when($request->boolean('giliran') && $request->user()->role->nama_role !== 'admin', fn (Builder $q) => $this->stages->filterKerjaan($q, $request->user()))
            ->latest('id');

        // Angka chip dihitung dari seluruh hasil filter (alur, cari, giliran), bukan halaman yang terbuka.
        $hitung = ['semua' => (clone $query)->count()];
        foreach (self::KERJAAN as $k) {
            $hitung[$k] = $this->stages->filterKerjaan(clone $query, $request->user(), $k)->count();
        }
        if (isset($validated['kerjaan'])) {
            $this->stages->filterKerjaan($query, $request->user(), $validated['kerjaan']);
        }

        return PengolahanGabahResource::collection($query->paginate($validated['per_page'] ?? 20))
            ->additional(['hitung' => $hitung]);
    }

    public function show(Request $request, int $id)
    {
        $pengolahan = $this->stages->queryUntuk($request->user())
            ->with('riwayatPenolakan.penolak:id,username')
            ->findOrFail($id);

        return new PengolahanGabahResource($pengolahan);
    }

    /** Form penerimaan HGL (Gudang); sama untuk buat alur GDG dan isi/perbaiki HGL. */
    private const ATURAN_HGL = [
        'tanggal_terima' => ['required', 'date', 'before_or_equal:today'],
        'hgl_kg' => ['required', 'numeric', 'gt:0', 'max:999999999999.99'],
        'estimasi_gabah_kg' => ['required', 'numeric', 'gt:0', 'max:999999999999.99'],
        'plat_mobil' => ['required', 'string', 'max:20'],
        'supir' => ['required', 'string', 'max:100'],
    ];

    /** Seperti buat transaksi TJP/MPP: cukup pilih gudang, nomor terbit sebagai draft. */
    /** Makloon diisi di form tahap pertama; wajibnya diperiksa service (hanya tahap pertama). */
    private const ATURAN_MAKLOON = ['makloon_user_id' => ['nullable', 'integer', 'exists:users,id']];

    public function store(Request $request)
    {
        $validated = $request->validate(['gudang_id' => ['required', 'integer', 'exists:gudang,id']]);

        return response()->json([
            'data' => new PengolahanGabahResource($this->stages->buat($request->user(), $validated)),
        ], 201);
    }

    public function hgl(Request $request, PengolahanGabah $pengolahanGabah)
    {
        $validated = $request->validate($this->aturan($request, [...self::ATURAN_HGL, ...self::ATURAN_MAKLOON]));

        return new PengolahanGabahResource($this->simpanAtauKirim($request, $pengolahanGabah, 'hgl', $validated));
    }

    public function lhpk(Request $request, PengolahanGabah $pengolahanGabah)
    {
        $validated = $request->validate(
            $this->aturan($request, [...$this->aturanLhpk($pengolahanGabah), ...self::ATURAN_MAKLOON]),
            ['no_lhpk.unique' => 'Nomor LHPK sudah digunakan.'],
        );

        return new PengolahanGabahResource($this->simpanAtauKirim($request, $pengolahanGabah, 'lhpk', $validated));
    }

    /**
     * Koreksi data terkunci (KF-12, kontrak API #9). Field sama dengan form HGL/LHPK milik role
     * pelaku (wajib lengkap) + alasan. Makloon tidak ikut dikoreksi. 422 `kuota_koreksi` bila
     * jatah habis. Respons membawa sisa jatah di `kuota_koreksi`.
     */
    public function koreksi(Request $request, PengolahanGabah $pengolahanGabah)
    {
        $aturan = $request->user()->role->nama_role === 'gudang' ? self::ATURAN_HGL : $this->aturanLhpk($pengolahanGabah);
        $validated = $request->validate(
            [...$aturan, 'alasan' => ['required', 'string', 'min:5', 'max:500']],
            ['no_lhpk.unique' => 'Nomor LHPK sudah digunakan.'],
        );
        $alasan = $validated['alasan'];
        unset($validated['alasan']);

        [$pengolahan, $sisa] = $this->stages->koreksi($pengolahanGabah, $request->user(), $validated, $alasan);

        return (new PengolahanGabahResource($pengolahan))->additional(['kuota_koreksi' => $sisa]);
    }

    private function aturanLhpk(PengolahanGabah $pengolahan): array
    {
        return [
            'no_lhpk' => ['required', 'string', 'max:50', Rule::unique('data_lhpk', 'no_lhpk')->ignore($pengolahan->lhpk?->id)],
            'tanggal_lhpk' => ['required', 'date', 'before_or_equal:today'],
            'kuantum_olah_kg' => ['required', 'numeric', 'gt:0', 'max:999999999999.99'],
            'ka1' => ['nullable', 'numeric', 'between:0,100'],
            'ka2' => ['nullable', 'numeric', 'between:0,100'],
            'ka3' => ['nullable', 'numeric', 'between:0,100'],
            'broken_kg' => ['nullable', 'numeric', 'min:0', 'max:999999999999.99'],
            'menir_kg' => ['nullable', 'numeric', 'min:0', 'max:999999999999.99'],
            'katul_kg' => ['nullable', 'numeric', 'min:0', 'max:999999999999.99'],
            'reject_kg' => ['nullable', 'numeric', 'min:0', 'max:999999999999.99'],
        ];
    }

    /**
     * `aksi=draft` (Simpan draft): isian boleh belum lengkap -- aturan `required` dilonggarkan
     * jadi `nullable`, tipe & batas nilai tetap diperiksa. Tanpa `aksi` = Kirim (wajib lengkap).
     */
    private function aturan(Request $request, array $rules): array
    {
        $request->validate(['aksi' => ['sometimes', Rule::in(['draft', 'kirim'])]]);
        if ($request->input('aksi') !== 'draft') {
            return $rules;
        }

        return array_map(fn (array $r) => array_map(fn ($x) => $x === 'required' ? 'nullable' : $x, $r), $rules);
    }

    private function simpanAtauKirim(Request $request, PengolahanGabah $pengolahan, string $jenis, array $data)
    {
        return $request->input('aksi') === 'draft'
            ? $this->stages->simpanDraft($pengolahan, $request->user(), $jenis, $data)
            : $this->stages->kirimData($pengolahan, $request->user(), $jenis, $data);
    }

    public function terima(Request $request, PengolahanGabah $pengolahanGabah)
    {
        // tanggal_out hanya dipakai (dan diwajibkan service) untuk Pengadaan.
        $validated = $request->validate(['tanggal_out' => ['nullable', 'date']]);

        return new PengolahanGabahResource($this->stages->terima($pengolahanGabah, $request->user(), $validated['tanggal_out'] ?? null));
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
        $jenis = $collection === 'foto_nota_timbang' ? 'hgl' : 'lhpk';
        // Foto hanya boleh diganti selama datanya boleh diisi (aturan sama dengan PATCH hgl/lhpk):
        // setelah dikirim dan sedang diperiksa tahap berikutnya, foto ikut beku.
        abort_unless(in_array('isi_'.$jenis, $this->stages->aksiTersedia($pengolahanGabah, $request->user()), true), 422, 'Foto tidak bisa diubah: belum giliran Anda atau data sudah dikirim/terkunci.');
        // Foto menempel ke baris data tahap, jadi simpan draft dulu.
        $model = $pengolahanGabah->{$jenis} ?? abort(422, 'Simpan draft data dulu sebelum mengunggah foto.');
        $media = $model->addMediaFromRequest('foto')->toMediaCollection($collection);
        AuditLog::create([
            'pengolahan_gabah_id' => $pengolahanGabah->id,
            'user_id' => $request->user()->id,
            'aksi' => 'unggah_foto_pengolahan',
            'detail' => ['jenis_foto' => $collection, 'file_name' => $media->file_name],
        ]);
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
