<?php

declare(strict_types=1);

use App\Http\Controllers\Api\V1\Mobile\DepotDashboardController;
use App\Http\Controllers\Api\V1\Mobile\MobileAuthController;
use App\Http\Controllers\Api\V1\Mobile\PackageLabelController;
use App\Http\Controllers\Api\V1\Mobile\PackagePhotoController;
use App\Http\Controllers\Api\V1\Mobile\SyncController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Application mobile — /api/v1/mobile
|--------------------------------------------------------------------------
|
| Connexion publique (limitée) ; tout le reste derrière `auth:sanctum` puis
| `mobile.context`, qui revérifie compte, appareil, appartenance et
| permission à chaque requête.
*/

Route::post('auth/login', [MobileAuthController::class, 'login'])
    ->middleware('throttle:mobile-login')->name('auth.login');

Route::middleware(['auth:sanctum', 'mobile.context', 'throttle:mobile'])->group(static function (): void {
    Route::get('auth/me', [MobileAuthController::class, 'me'])->name('auth.me');
    Route::post('auth/logout', [MobileAuthController::class, 'logout'])->name('auth.logout');
    Route::get('packages/{package}/label', [PackageLabelController::class, 'show'])->name('packages.label');
    Route::get('depots/{depot}/dashboard', [DepotDashboardController::class, 'show'])->name('depots.dashboard');
    Route::get('packages/{package}/photos', [PackagePhotoController::class, 'index'])->name('packages.photos.index');
    Route::get('packages/{package}/photos/{document}', [PackagePhotoController::class, 'show'])->name('packages.photos.show');
});

// Le protocole est vérifié après le contexte (une révocation prime) et avant le débit (un appareil trop ancien ne consomme rien).
Route::middleware(['auth:sanctum', 'mobile.context', 'mobile.protocol'])->prefix('sync')->name('sync.')->group(static function (): void {
    Route::middleware('throttle:mobile-sync')->group(static function (): void {
        Route::get('changes', [SyncController::class, 'changes'])->name('changes');
        Route::post('operations', [SyncController::class, 'operations'])->name('operations');
    });
    Route::get('bootstrap', [SyncController::class, 'bootstrap'])->middleware('throttle:mobile-bootstrap')->name('bootstrap');
    Route::post('media', [SyncController::class, 'media'])->middleware('throttle:mobile-media')->name('media');
});
