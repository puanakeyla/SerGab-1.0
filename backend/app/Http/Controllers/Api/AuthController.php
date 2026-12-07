<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\AuditLogService;
use App\Support\AksesPeran;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\PersonalAccessToken;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function __construct(private AuditLogService $auditLog) {}

    public function login(Request $request)
    {
        $credentials = $request->validate([
            'username' => ['required', 'string'],
            'password' => ['required', 'string'],
        ]);
        // Aplikasi mobile mengirim device_name dan menerima Bearer token; SPA web tetap pakai cookie.
        $deviceName = $request->validate(['device_name' => ['nullable', 'string', 'max:100']])['device_name'] ?? null;

        $user = User::where('username', $credentials['username'])->first();

        if (! $user || ! $user->is_active || ! Hash::check($credentials['password'], $user->password)) {
            // Percobaan gagal ikut tercatat (pelaku null bila username tidak dikenal) untuk telusur keamanan.
            $this->auditLog->log($user, 'login_gagal', null, ['username' => $credentials['username'], 'ip' => $request->ip()]);

            throw ValidationException::withMessages([
                'username' => ['Username atau password salah.'],
            ]);
        }

        $this->auditLog->log($user, 'login', null, ['perangkat' => $deviceName ?? 'web', 'ip' => $request->ip()]);

        if ($deviceName) {
            return response()->json([
                'user' => $this->payloadUser($user),
                'token' => $user->createToken($deviceName)->plainTextToken,
            ]);
        }

        Auth::guard('web')->login($user);

        if ($request->hasSession()) {
            $request->session()->regenerate();
        }

        return response()->json([
            'user' => $this->payloadUser($user),
        ]);
    }

    public function logout(Request $request)
    {
        $this->auditLog->log($request->user(), 'logout', null, ['ip' => $request->ip()]);
        $token = $request->user()->currentAccessToken();
        if ($token instanceof PersonalAccessToken) {
            $token->delete();

            return response()->noContent();
        }

        Auth::guard('web')->logout();

        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        return response()->noContent();
    }

    public function me(Request $request)
    {
        return response()->json([
            'user' => $this->payloadUser($request->user()),
        ]);
    }

    /** User + menu & tombol sesuai perannya (App\Support\AksesPeran), dipakai web dan mobile. */
    private function payloadUser(User $user): array
    {
        $user->load('role');

        return [...$user->toArray(), 'akses' => AksesPeran::untuk($user->role?->nama_role)];
    }
}
