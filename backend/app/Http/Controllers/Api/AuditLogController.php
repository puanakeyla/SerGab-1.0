<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\AuditLogResource;
use App\Models\AuditLog;
use Illuminate\Http\Request;

class AuditLogController extends Controller
{
    /** Aksi modul akun (login/logout), tidak punya relasi transaksi/pengolahan. */
    private const AKSI_AKUN = ['login', 'login_gagal', 'logout'];

    /**
     * Filter (semua opsional): q (ID transaksi / No pengolahan / No MO / username), aksi,
     * role pelaku, user_id, transaksi_id, pengolahan_gabah_id, mo_id,
     * modul (transaksi | pengolahan | admin | akun), dari & sampai (tanggal, inklusif;
     * alias kontrak API: tanggal_dari & tanggal_sampai).
     */
    public function index(Request $request)
    {
        $request->mergeIfMissing(array_filter([
            'dari' => $request->input('tanggal_dari'),
            'sampai' => $request->input('tanggal_sampai'),
        ]));

        $request->validate([
            'dari' => ['nullable', 'date'],
            'sampai' => ['nullable', 'date', 'after_or_equal:dari'],
            'modul' => ['nullable', 'in:transaksi,pengolahan,admin,akun'],
            'user_id' => ['nullable', 'integer'],
            'pengolahan_gabah_id' => ['nullable', 'integer'],
            'mo_id' => ['nullable', 'integer'],
            'per_page' => ['nullable', 'integer', 'between:1,100'],
        ]);

        $logs = AuditLog::with(['user.role', 'pengolahanGabah:id,no_pengolahan', 'mo:id,no_mo'])
            ->when($request->filled('transaksi_id'), fn ($query) => $query->where('transaksi_id', $request->string('transaksi_id')))
            ->when($request->filled('pengolahan_gabah_id'), fn ($query) => $query->where('pengolahan_gabah_id', $request->integer('pengolahan_gabah_id')))
            ->when($request->filled('mo_id'), fn ($query) => $query->where('mo_id', $request->integer('mo_id')))
            ->when($request->filled('user_id'), fn ($query) => $query->where('user_id', $request->integer('user_id')))
            ->when($request->filled('aksi'), fn ($query) => $query->where('aksi', $request->string('aksi')))
            ->when($request->string('q')->trim()->toString(), fn ($query, $q) => $query->where(fn ($w) => $w
                ->where('transaksi_id', 'like', "%{$q}%")
                ->orWhereHas('pengolahanGabah', fn ($p) => $p->where('no_pengolahan', 'like', "%{$q}%"))
                ->orWhereHas('mo', fn ($m) => $m->where('no_mo', 'like', "%{$q}%"))
                ->orWhereHas('user', fn ($u) => $u->where('username', 'like', "%{$q}%"))))
            ->when($request->filled('role'), fn ($query) => $query->whereHas('user.role', fn ($r) => $r->where('nama_role', $request->string('role'))))
            ->when($request->input('modul'), fn ($query, $modul) => match ($modul) {
                'transaksi' => $query->whereNotNull('transaksi_id'),
                'pengolahan' => $query->where(fn ($w) => $w->whereNotNull('pengolahan_gabah_id')->orWhereNotNull('mo_id')),
                'admin' => $query->where('aksi', 'like', 'admin%'),
                'akun' => $query->whereIn('aksi', self::AKSI_AKUN),
            })
            ->when($request->filled('dari'), fn ($query) => $query->whereDate('created_at', '>=', $request->date('dari')))
            ->when($request->filled('sampai'), fn ($query) => $query->whereDate('created_at', '<=', $request->date('sampai')))
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate($request->integer('per_page', 20));

        return AuditLogResource::collection($logs);
    }
}
