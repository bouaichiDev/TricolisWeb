<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Concerns;

use App\Modules\Planning\Optimization\OptimizationRefused;
use App\Modules\Planning\TomTom\TomTomFailure;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;

/**
 * Réponses d'erreur du calcul d'itinéraire : un code stable (`errors.code`), jamais
 * la clé, l'URL ni la réponse du fournisseur.
 */
trait RendersPlanningFailures
{
    protected function tomtomFailure(TomTomFailure $failure): JsonResponse
    {
        $status = match ($failure->reason) {
            TomTomFailure::QUOTA_EXCEEDED => 429,
            TomTomFailure::NO_ROUTE => 422,
            TomTomFailure::UNAVAILABLE => 503,
            default => 502,
        };

        $message = match ($failure->reason) {
            TomTomFailure::QUOTA_EXCEEDED => 'Quota du fournisseur d’itinéraires atteint : réessayez plus tard.',
            TomTomFailure::INVALID_KEY => 'Fournisseur d’itinéraires mal configuré (clé refusée).',
            TomTomFailure::NO_ROUTE => 'Aucun itinéraire entre ces points.',
            TomTomFailure::UNAVAILABLE => 'Fournisseur d’itinéraires indisponible : réessayez plus tard.',
            default => 'Le fournisseur d’itinéraires a refusé la demande.',
        };

        return ApiResponse::error($message, $status, ['code' => $failure->reason]);
    }

    protected function refused(OptimizationRefused $refused): JsonResponse
    {
        return ApiResponse::error($refused->getMessage(), $refused->status, ['code' => $refused->reason]);
    }
}
