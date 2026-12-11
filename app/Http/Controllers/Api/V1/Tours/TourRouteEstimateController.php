<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Tours;

use App\Http\Controllers\Api\V1\Concerns\RendersPlanningFailures;
use App\Http\Controllers\Api\V1\Concerns\ResolvesTourScope;
use App\Http\Controllers\Controller;
use App\Http\Resources\Api\V1\Planning\RouteEstimateResource;
use App\Modules\Planning\Estimates\RouteEstimates;
use App\Modules\Planning\TomTom\TomTomFailure;
use App\Modules\Tours\Models\Tour;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * L'horaire estimé d'une tournée (ETA, segments, pauses, alertes, tracé).
 *
 * Le tracé et les données de trafic restent un cache borné. Un recalcul
 * explicite met aussi à jour les périodes de conduite du plan.
 */
class TourRouteEstimateController extends Controller
{
    use RendersPlanningFailures;
    use ResolvesTourScope;

    /**
     * Lire l'estimé courant.
     *
     * Permission requise : `tours.view`. Estimé absent, expiré ou périmé
     * (`stale: true`) : un recalcul part en file (`queued: true`), sauf en mode
     * live où la carte attend le résultat pour afficher le trajet courant.
     */
    public function show(Request $request, Tour $tour, RouteEstimates $estimates): JsonResponse
    {
        $this->guardTour($tour);
        $this->authorize('view', $tour);
        $this->guardReservation($tour);

        try {
            $result = $estimates->current($tour, live: $request->boolean('live'));
        } catch (TomTomFailure $failure) {
            return $this->tomtomFailure($failure);
        }

        return ApiResponse::ok(new RouteEstimateResource(['tourId' => $tour->id, ...$result]));
    }

    /**
     * Recalculer maintenant.
     *
     * Permission requise : `tours.update` (le calcul consomme le quota du
     * fournisseur). 429 quota, 503 indisponible, 502 clé refusée : `errors.code`.
     */
    public function recalculate(Tour $tour, RouteEstimates $estimates): JsonResponse
    {
        $this->guardTour($tour);
        $this->authorize('update', $tour);
        $this->guardDraftOwner($tour);
        $this->guardReservation($tour);

        try {
            $estimate = $estimates->recompute($tour, persistPeriods: true);
        } catch (TomTomFailure $failure) {
            return $this->tomtomFailure($failure);
        }

        return ApiResponse::ok(new RouteEstimateResource(['tourId' => $tour->id, 'estimate' => $estimate, 'stale' => false, 'queued' => false]));
    }
}
