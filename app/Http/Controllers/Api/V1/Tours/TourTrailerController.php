<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Tours;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Api\V1\Concerns\ResolvesTourScope;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Tours\AttachTourTrailerRequest;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Tours\Actions\AttachTrailerToTour;
use App\Modules\Tours\Actions\DetachTrailerFromTour;
use App\Modules\Tours\Models\Tour;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Remorques attelées à une tournée.
 */
class TourTrailerController extends Controller
{
    use BuildsAuditContext;
    use ResolvesTourScope;

    /**
     * Atteler une remorque.
     *
     * Permission requise : `tours.update`. Refusée en 422 si la tournée n'a
     * pas de véhicule, si l'attelage est incompatible, si l'ensemble compte
     * déjà deux remorques, si la remorque roule le même jour sur une autre
     * tournée ou si la tournée est clôturée.
     */
    public function store(AttachTourTrailerRequest $request, Tour $tour, AttachTrailerToTour $action): JsonResponse
    {
        $organizationId = $this->guardTour($tour);
        $this->guardDraftOwner($tour);
        $this->authorize('update', $tour);

        $link = $action->execute($tour, $request->validated('trailerId'), $this->auditContext($request, $organizationId));

        return ApiResponse::created([
            'id' => $link->id,
            'tourId' => $link->tour_id,
            'trailerId' => $link->trailer_id,
            'position' => $link->position,
        ]);
    }

    /**
     * Dételer une remorque.
     *
     * Permission requise : `tours.update`.
     *
     * @response 204
     */
    public function destroy(Request $request, Tour $tour, Trailer $trailer, DetachTrailerFromTour $action): JsonResponse
    {
        $organizationId = $this->guardTour($tour);
        $this->guardDraftOwner($tour);
        $this->authorize('update', $tour);

        $action->execute($tour, $trailer, $this->auditContext($request, $organizationId));

        return ApiResponse::noContent();
    }
}
