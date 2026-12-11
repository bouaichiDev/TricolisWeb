<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Tours;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Api\V1\Concerns\ResolvesTourScope;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Tours\LoadHandlingEquipmentRequest;
use App\Modules\Resources\Models\HandlingEquipment;
use App\Modules\Tours\Actions\LoadHandlingEquipment;
use App\Modules\Tours\Actions\UnloadHandlingEquipment;
use App\Modules\Tours\Models\Tour;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Engins de manutention embarqués sur une tournée. */
class TourHandlingEquipmentController extends Controller
{
    use BuildsAuditContext;
    use ResolvesTourScope;

    /**
     * Embarquer un engin.
     *
     * Permission requise : `tours.update`. Refusé en 422 si la tournée est
     * clôturée, si l'engin y est déjà ou s'il est sur une autre tournée non
     * annulée le même jour.
     */
    public function store(LoadHandlingEquipmentRequest $request, Tour $tour, LoadHandlingEquipment $action): JsonResponse
    {
        $organizationId = $this->guardTour($tour);
        $this->guardDraftOwner($tour);
        $this->authorize('update', $tour);

        $link = $action->execute($tour, $request->validated('handlingEquipmentId'), $this->auditContext($request, $organizationId));

        return ApiResponse::created([
            'id' => $link->id,
            'tourId' => $link->tour_id,
            'handlingEquipmentId' => $link->handling_equipment_id,
        ]);
    }

    /**
     * Débarquer un engin.
     *
     * Permission requise : `tours.update`. Un engin absent de la tournée renvoie 404.
     *
     * @response 204
     */
    public function destroy(Request $request, Tour $tour, HandlingEquipment $handlingEquipment, UnloadHandlingEquipment $action): JsonResponse
    {
        $organizationId = $this->guardTour($tour);
        abort_unless($handlingEquipment->organization_id === $organizationId, 404, 'Engin introuvable.');
        $this->guardDraftOwner($tour);
        $this->authorize('update', $tour);

        $action->execute($tour, $handlingEquipment, $this->auditContext($request, $organizationId));

        return ApiResponse::noContent();
    }
}
