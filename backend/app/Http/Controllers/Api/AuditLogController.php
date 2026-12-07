<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\AuditLogResource;
use App\Models\AuditLog;
use Illuminate\Http\Request;

class AuditLogController extends Controller
{
    /**
     * Filter (semua opsional): q (ID transaksi / username), aksi, role pelaku,
     * modul (transaksi | pengolahan | admin), dari & sampai (tanggal, inklusif).
     */
    public function index(Request $request)
    {
        $request->validate([
            'dari' => ['nullable', 'date'],
            'sampai' => ['nullable', 'date', 'after_or_equal:dari'],
            'modul' => ['nullable', 'in:transaksi,pengolahan,admin'],
            'per_page' => ['nullable', 'integer', 'between:1,100'],
        ]);

        $logs = AuditLog::with(['user.role'])
            ->when($request->filled('transaksi_id'), fn ($query) => $query->where('transaksi_id', $request->string('transaksi_id')))
            ->when($request->filled('aksi'), fn ($query) => $query->where('aksi', $request->string('aksi')))
            ->when($request->string('q')->trim()->toString(), fn ($query, $q) => $query->where(fn ($w) => $w
                ->where('transaksi_id', 'like', "%{$q}%")
                ->orWhereHas('user', fn ($u) => $u->where('username', 'like', "%{$q}%"))))
            ->when($request->filled('role'), fn ($query) => $query->whereHas('user.role', fn ($r) => $r->where('nama_role', $request->string('role'))))
            ->when($request->input('modul'), fn ($query, $modul) => match ($modul) {
                'transaksi' => $query->whereNotNull('transaksi_id'),
                'pengolahan' => $query->where(fn ($w) => $w->whereNotNull('pengolahan_gabah_id')->orWhereNotNull('mo_id')),
                'admin' => $query->where('aksi', 'like', 'admin%'),
            })
            ->when($request->filled('dari'), fn ($query) => $query->whereDate('created_at', '>=', $request->date('dari')))
            ->when($request->filled('sampai'), fn ($query) => $query->whereDate('created_at', '<=', $request->date('sampai')))
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate($request->integer('per_page', 20));

        return AuditLogResource::collection($logs);
    }
}
