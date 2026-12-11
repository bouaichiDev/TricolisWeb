<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Tours;

use App\Http\Controllers\Api\V1\Concerns\ResolvesTourScope;
use App\Http\Controllers\Controller;
use App\Http\Resources\Api\V1\Tours\TourCostResource;
use App\Modules\Resources\Models\ResourceCost;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Services\Cost\TourCostEstimate;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;

/** Coût et marge estimés d’une tournée. */
class TourCostController extends Controller
{
    use ResolvesTourScope;

    /**
     * Estimer le coût et la marge d’une tournée.
     *
     * Permission requise : `resources.costs.view` ET `tours.view`. Les taux sont ceux valides à la date de la
     * tournée. Une distance ou une durée inconnue exclut la ligne du total (`quantity` et `amount` à null)
     * et ajoute un avertissement. Tournée d’une autre organisation : 404.
     */
    public function show(Tour $tour, TourCostEstimate $estimate): JsonResponse
    {
        $organizationId = $this->guardTour($tour);
        $this->authorize('view', $tour);
        $this->authorize('viewEstimate', [ResourceCost::class, $organizationId]);

        return ApiResponse::ok(new TourCostResource($estimate->for($tour)));
    }
}
