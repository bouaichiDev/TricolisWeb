<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Drivers;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Drivers\ListDriverTimesRequest;
use App\Http\Resources\Api\V1\Drivers\DriverActivityHistoryResource;
use App\Http\Resources\Api\V1\Drivers\DriverActivityListResource;
use App\Modules\Audit\Models\AuditLog;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Drivers\Models\DriverActivity;
use App\Modules\Drivers\Queries\DriverActivityListQuery;
use App\Modules\Drivers\Services\ActivityAnomaly;
use App\Modules\Drivers\Support\ActivityTypes;
use App\Shared\Database\MorphMap;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * L'écran des temps des chauffeurs, en lecture : toute l'organisation active, ses
 * réglages, l'historique d'une activité. La création et la correction restent à
 * `DriverActivityController`.
 */
class DriverTimesController extends Controller
{
    /**
     * Lister les temps des chauffeurs de l'organisation.
     *
     * Permission requise : `drivers.view`. `from` et `to` obligatoires (`Y-m-d`,
     * jours de l'organisation, au plus 31 jours), à l'heure officielle de début.
     * Filtres : `driverId`, `providerId`, `tourId`, `type`, `anomaly=1` (ajoute les
     * activités restées ouvertes depuis avant la période). Pagination `page`, `perPage`.
     */
    public function index(ListDriverTimesRequest $request, DriverActivityListQuery $query): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('viewAny', [Driver::class, $organizationId]);

        return ApiResponse::paginated($query->paginate($request, $organizationId)
            ->through(static fn (DriverActivity $activity) => new DriverActivityListResource($activity)));
    }

    /**
     * Les types d'activité, la règle de pause et le seuil d'alerte en vigueur.
     *
     * Permission requise : `drivers.view`. L'écran n'écrit aucun code en dur.
     */
    public function settings(): JsonResponse
    {
        $this->authorize('viewAny', [Driver::class, $this->requireOrganizationId()]);

        return ApiResponse::ok([
            'types' => ActivityTypes::settings(),
            'breaks' => ['afterMinutes' => (int) config('mobile.breaks.after_minutes'), 'durationMinutes' => (int) config('mobile.breaks.duration_minutes')],
            'anomalies' => ['longBreakMinutes' => ActivityAnomaly::longBreakMinutes()],
        ]);
    }

    /**
     * L'historique des corrections d'une activité.
     *
     * Permission requise : `drivers.view`, et non `audit.view` : qui contrôle les
     * temps voit ce qui a changé sur eux, sans ouvrir tout le journal de
     * l'organisation. Hors organisation : 404.
     */
    public function history(Request $request, DriverActivity $driverActivity): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        abort_unless($driverActivity->organization_id === $organizationId, 404, 'Activité introuvable.');
        $this->authorize('view', $driverActivity->driver);

        $logs = AuditLog::with('user:id,first_name,last_name')->where('organization_id', $organizationId)
            ->where('entity_type', MorphMap::DRIVER_ACTIVITY)->where('entity_id', $driverActivity->id)
            ->orderByDesc('created_at')->orderByDesc('id')->get();

        return ApiResponse::ok(DriverActivityHistoryResource::collection($logs)->resolve($request));
    }
}
