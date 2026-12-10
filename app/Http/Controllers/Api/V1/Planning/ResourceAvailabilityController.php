<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Planning;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Planning\ResourceAvailabilityRequest;
use App\Modules\Agencies\Services\DepotScopeGuard;
use App\Modules\Organizations\Support\OrganizationClock;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\ResourceWorkSchedule;
use App\Modules\Resources\Queries\ResourceDayQuery;
use App\Shared\Http\Responses\ApiResponse;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;

/** Disponibilité du jour des ressources, pour l'écran de planification. */
class ResourceAvailabilityController extends Controller
{
    /**
     * Lister les ressources d'un type avec leur journée.
     *
     * Permission requise : `resources.availability.view` ET la lecture du type
     * de ressource. Paramètres obligatoires : `type` (driver, vehicle, trailer,
     * handling_equipment) et `date` (AAAA-MM-JJ, jour de l'organisation).
     * Paramètre facultatif : `depotId`, dépôt d'attache (de l'organisation active) ; seules les ressources
     * qui en partent sont listées (dépôt de départ, ou `depot_id` des engins de manutention). Les
     * ressources sont celles de l'index du type (chauffeurs et aides compris),
     * triées par code. `availableNow` est évalué à l'instant présent pour le
     * jour courant, sinon pour le jour entier (tournées ignorées).
     */
    public function index(ResourceAvailabilityRequest $request, ResourceDayQuery $query, DepotScopeGuard $depots): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $type = ResourceType::from($request->validated('type'));
        $this->authorize('viewFor', [ResourceWorkSchedule::class, $type, $organizationId]);

        $depotId = $request->validated('depotId');
        if ($depotId !== null) {
            $depots->depot($depotId, $organizationId);
        }

        $timezone = OrganizationClock::timezone($organizationId);
        $day = CarbonImmutable::parse($request->validated('date'), $timezone)->startOfDay();

        return ApiResponse::ok($query->forDay($type, $organizationId, $day, $timezone, $depotId));
    }
}
