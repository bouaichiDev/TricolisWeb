<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Drivers;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Drivers\CorrectDriverActivityRequest;
use App\Http\Requests\Api\V1\Drivers\ListDriverActivityRequest;
use App\Http\Requests\Api\V1\Drivers\StoreDriverActivityRequest;
use App\Http\Resources\Api\V1\Drivers\DriverActivityResource;
use App\Modules\Drivers\Actions\CorrectDriverActivity;
use App\Modules\Drivers\Actions\CreateDriverActivity;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Drivers\Models\DriverActivity;
use App\Modules\Drivers\Services\DriverDay;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Carbon;

/**
 * Les temps déclarés par un chauffeur de l'organisation active : service,
 * pauses, attentes, résumé par jour, leur création et leur correction. Un chauffeur ou une
 * activité hors périmètre renvoie 404.
 */
class DriverActivityController extends Controller
{
    use BuildsAuditContext;

    /**
     * Lister les activités d'un chauffeur sur une période.
     *
     * Permission requise : `drivers.view`. `from` et `to` (`Y-m-d`, jours de
     * l'organisation, au plus 31 jours) ; renvoie les activités commencées
     * dans la période et un résumé par jour (`days`).
     */
    public function index(ListDriverActivityRequest $request, Driver $driver, DriverDay $days): JsonResponse
    {
        abort_unless($driver->organization_id === $this->requireOrganizationId(), 404, 'Chauffeur introuvable.');
        $this->authorize('view', $driver);

        $period = $days->period($driver, (string) $request->validated('from'), (string) $request->validated('to'));

        return ApiResponse::ok([
            'activities' => DriverActivityResource::collection($period['activities'])->resolve($request),
            'days' => $period['days'],
        ]);
    }

    /**
     * Créer une activité que le chauffeur n'a pas déclarée.
     *
     * Permission requise : `drivers.correct_activities`. Motif obligatoire ;
     * ses heures font foi ; une période à venir, à l'envers ou qui en recouvre
     * une autre qui la gêne est refusée (422). Audit `driver_activity.created`.
     */
    public function store(StoreDriverActivityRequest $request, Driver $driver, CreateDriverActivity $action): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        abort_unless($driver->organization_id === $organizationId, 404, 'Chauffeur introuvable.');
        $this->authorize('correctActivities', $driver);

        $endedAt = $request->validated('endedAt');
        $created = $action->execute($driver, (string) $request->validated('type'), Carbon::parse((string) $request->validated('startedAt'))->utc(),
            $endedAt === null ? null : Carbon::parse((string) $endedAt)->utc(), (string) $request->validated('reason'),
            $this->auditContext($request, $organizationId));

        return ApiResponse::created(new DriverActivityResource($created));
    }

    /**
     * Corriger les heures d'une activité.
     *
     * Permission requise : `drivers.correct_activities`. Motif obligatoire ;
     * les heures corrigées font foi ; une période qui en recouvre une autre
     * qui la gêne est refusée (422). Audit `driver_activity.corrected`.
     */
    public function update(CorrectDriverActivityRequest $request, DriverActivity $driverActivity, CorrectDriverActivity $action): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        abort_unless($driverActivity->organization_id === $organizationId, 404, 'Activité introuvable.');
        $this->authorize('correctActivities', $driverActivity->driver);

        $endedAt = $request->validated('endedAt');
        $corrected = $action->execute($driverActivity, Carbon::parse((string) $request->validated('startedAt'))->utc(),
            $endedAt === null ? null : Carbon::parse((string) $endedAt)->utc(), (string) $request->validated('reason'),
            $this->auditContext($request, $organizationId));

        return ApiResponse::ok(new DriverActivityResource($corrected));
    }
}
