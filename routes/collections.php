<?php

use App\Http\Controllers\Api\V1\Collections\CollectionController;
use App\Http\Controllers\Api\V1\Collections\CollectionDeclarationController;
use App\Http\Controllers\Api\V1\Collections\CollectionSettingsController;
use Illuminate\Support\Facades\Route;

/*
| Encaissements sur un service, dans le groupe `organization` de `api.php` : l'organisation est celle de l'en-tête, jamais un
| identifiant reçu. Une ressource d'une autre organisation répond 404.
*/

Route::get('collections', [CollectionController::class, 'index'])->name('collections.index');
Route::get('collections/summary', [CollectionController::class, 'summary'])->name('collections.summary');
Route::get('collections/settings', CollectionSettingsController::class)->name('collections.settings');
Route::get('collections/{collection}', [CollectionController::class, 'show'])->name('collections.show');
Route::get('collections/{collection}/history', [CollectionController::class, 'history'])->name('collections.history');
Route::post('order-services/{orderService}/collection', [CollectionController::class, 'save'])->name('order-services.collection.save');

Route::get('collection-declarations', [CollectionDeclarationController::class, 'index'])->name('collection-declarations.index');
Route::get('collection-declarations/{declaration}', [CollectionDeclarationController::class, 'show'])->name('collection-declarations.show');
Route::get('collection-declarations/{declaration}/documents/{document}', [CollectionDeclarationController::class, 'document'])->name('collection-declarations.documents.show');
Route::post('collection-declarations/{declaration}/validate', [CollectionDeclarationController::class, 'approve'])->name('collection-declarations.validate');
Route::post('collection-declarations/{declaration}/reject', [CollectionDeclarationController::class, 'reject'])->name('collection-declarations.reject');
