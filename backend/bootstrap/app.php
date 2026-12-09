<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use App\Http\Middleware\PastikanUserAktif;
use App\Http\Middleware\VerifikasiIdempotencyKey;
use App\Http\Middleware\RoleMiddleware as AppRoleMiddleware;
use Spatie\Permission\Middleware\PermissionMiddleware;
use Spatie\Permission\Middleware\RoleOrPermissionMiddleware;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response as SymfonyResponse;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware) {
        $middleware->statefulApi();
        // Tidak ada halaman login di backend (login ada di SPA/mobile). Tanpa ini middleware
        // auth memanggil route('login') yang tidak ada => 500, bukan 401.
        $middleware->redirectGuestsTo(fn (Request $request) => $request->is('api/*') ? null : '/');

        $middleware->alias([
            'user.aktif' => PastikanUserAktif::class,
            'idempotency' => VerifikasiIdempotencyKey::class,
            'role' => AppRoleMiddleware::class,
            'permission' => PermissionMiddleware::class,
            'role_or_permission' => RoleOrPermissionMiddleware::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions) {
        // Format galat seragam untuk /api (kontrak API "Format error"):
        // { "message": string, "errors"?: { field: string[] } }. 401 & 422 (validasi) sudah
        // berbentuk ini bawaan Laravel; di sini memastikan /api selalu JSON (tanpa header
        // Accept pun -- dulu 401 malah redirect ke route `login` yang tidak ada => 500) dan
        // abort(403)/abort(404) tanpa pesan tidak menghasilkan "message": "".
        $exceptions->shouldRenderJsonWhen(fn (Request $request) => $request->is('api/*') || $request->expectsJson());

        $exceptions->render(function (Throwable $e, Request $request) {
            if (! $request->is('api/*')) {
                return null;
            }

            $pesanBawaan = [
                400 => 'Permintaan tidak valid.',
                401 => 'Unauthenticated.',
                403 => 'Anda tidak berwenang mengakses halaman ini.',
                404 => 'Data tidak ditemukan.',
                405 => 'Metode tidak diizinkan untuk endpoint ini.',
                419 => 'Sesi kedaluwarsa. Muat ulang halaman lalu coba lagi.',
                422 => 'Data tidak valid.',
                429 => 'Too Many Attempts.',
                500 => 'Terjadi kesalahan pada server.',
            ];

            // Callback ini jalan SETELAH Laravel mengubah ModelNotFound/Authorization jadi
            // HttpException, jadi asalnya dicek lewat getPrevious(). Pesan bawaannya berbahasa
            // Inggris dan membocorkan nama kelas model ("No query results for model ...").
            if ($e->getPrevious() instanceof ModelNotFoundException) {
                return response()->json(['message' => $pesanBawaan[404]], 404);
            }
            if ($e->getPrevious() instanceof AuthorizationException) {
                return response()->json(['message' => $pesanBawaan[403]], 403);
            }
            if ($e instanceof HttpExceptionInterface) {
                $status = $e->getStatusCode();
                // Tidak ada route yang cocok: pesan router berbahasa Inggris ("The route ... could
                // not be found." / "The GET method is not supported ..."), ganti dengan pesan sendiri.
                if ($request->route() === null && in_array($status, [404, 405], true)) {
                    return response()->json(['message' => $status === 404 ? 'Endpoint tidak ditemukan.' : $pesanBawaan[405]], $status, $e->getHeaders());
                }
                $pesan = $e->getMessage() ?:($pesanBawaan[$status] ?? SymfonyResponse::$statusTexts[$status] ?? 'Terjadi kesalahan.');

                return response()->json(['message' => $pesan], $status, $e->getHeaders());
            }
            // Galat tak terduga: tanpa jejak/stack di produksi; saat debug biarkan Laravel menampilkan detail.
            if (! $e instanceof ValidationException && ! $e instanceof AuthenticationException
                && ! $e instanceof HttpResponseException && ! config('app.debug')) {
                return response()->json(['message' => $pesanBawaan[500]], 500);
            }

            return null;
        });
    })->create();
