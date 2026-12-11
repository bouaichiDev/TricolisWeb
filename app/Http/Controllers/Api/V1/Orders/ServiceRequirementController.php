<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Orders;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Orders\SyncServiceRequirementsRequest;
use App\Http\Resources\Api\V1\Orders\ServiceResource;
use App\Modules\Orders\Models\Service;
use App\Modules\Resources\Actions\SyncServiceRequirements;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;

/**
 * Exigences d'une prestation : les aptitudes que la tournée doit réunir pour
 * la rendre (hayon, habilitation, permis…).
 */
class ServiceRequirementController extends Controller
{
    use BuildsAuditContext;

    /**
     * Remplacer les exigences d'une prestation.
     *
     * Permission requise : `services.update`. Le corps porte l'ensemble complet
     * (`requirements: [{qualificationId, minLevel?, minValue?}]`) ; une liste
     * vide les retire toutes.
     */
    public function update(SyncServiceRequirementsRequest $request, string $service, SyncServiceRequirements $action): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $model = Service::where('organization_id', $organizationId)->whereKey($service)->first();

        abort_if($model === null, 404, 'Service introuvable.');
        $this->authorize('update', $model);

        $updated = $action->execute($model, $request->validated('requirements'), $this->auditContext($request, $organizationId));

        return ApiResponse::ok(new ServiceResource($updated));
    }
}
