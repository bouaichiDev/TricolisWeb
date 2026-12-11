<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Resources;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Resources\StoreMeasurementUnitRequest;
use App\Http\Requests\Api\V1\Resources\UpdateMeasurementUnitRequest;
use App\Http\Resources\Api\V1\Resources\MeasurementUnitResource;
use App\Modules\Resources\Actions\CreateMeasurementUnit;
use App\Modules\Resources\Actions\DeleteMeasurementUnit;
use App\Modules\Resources\Actions\UpdateMeasurementUnit;
use App\Modules\Resources\Exceptions\MeasurementUnitInUse;
use App\Modules\Resources\Models\MeasurementUnit;
use App\Shared\Http\Requests\ListRequest;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Unités de mesure de l’organisation active. */
class MeasurementUnitController extends Controller
{
    use BuildsAuditContext;

    /**
     * Lister les unités.
     *
     * Permission requise : `measurement_units.manage`, ou la lecture d’un type
     * de ressource (`drivers.view`, `vehicles.view`, `trailers.view`).
     */
    public function index(ListRequest $request): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('viewAny', [MeasurementUnit::class, $organizationId]);

        $query = MeasurementUnit::inOrganization($organizationId);

        if ($request->filled('search')) {
            $search = $request->validated('search');
            $query->where(fn ($q) => $q->where('code', 'like', "%{$search}%")->orWhere('name', 'like', "%{$search}%"));
        }

        $sort = $request->getSort('name', ['code', 'name', 'dimension']);
        $paginator = $query->orderBy($sort, $request->getDirection())->paginate($request->getPerPage());

        return ApiResponse::paginated($paginator->through(fn (MeasurementUnit $u) => new MeasurementUnitResource($u)));
    }

    /** Créer une unité. Permission requise : `measurement_units.manage`. */
    public function store(StoreMeasurementUnitRequest $request, CreateMeasurementUnit $action): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('create', [MeasurementUnit::class, $organizationId]);

        $unit = $action->execute($request->validated(), $this->auditContext($request, $organizationId));

        return ApiResponse::created(new MeasurementUnitResource($unit));
    }

    /** Consulter une unité. */
    public function show(MeasurementUnit $measurementUnit): JsonResponse
    {
        $this->guardScope($measurementUnit);
        $this->authorize('view', $measurementUnit);

        return ApiResponse::ok(new MeasurementUnitResource($measurementUnit));
    }

    /** Modifier une unité (422 pour une unité système). Permission requise : `measurement_units.manage`. */
    public function update(UpdateMeasurementUnitRequest $request, MeasurementUnit $measurementUnit, UpdateMeasurementUnit $action): JsonResponse
    {
        $organizationId = $this->guardScope($measurementUnit);
        $this->authorize('update', $measurementUnit);

        $unit = $action->execute($measurementUnit, $request->validated(), $this->auditContext($request, $organizationId));

        return ApiResponse::ok(new MeasurementUnitResource($unit));
    }

    /**
     * Supprimer une unité.
     *
     * Permission requise : `measurement_units.manage`. Refusé en 422 pour une
     * unité système, en 409 tant qu’une capacité l’utilise.
     *
     * @response 204
     */
    public function destroy(Request $request, MeasurementUnit $measurementUnit, DeleteMeasurementUnit $action): JsonResponse
    {
        $organizationId = $this->guardScope($measurementUnit);
        $this->authorize('delete', $measurementUnit);

        try {
            $action->execute($measurementUnit, $this->auditContext($request, $organizationId));
        } catch (MeasurementUnitInUse $exception) {
            return ApiResponse::error($exception->getMessage(), 409);
        }

        return ApiResponse::noContent();
    }

    private function guardScope(MeasurementUnit $unit): string
    {
        $organizationId = $this->requireOrganizationId();
        abort_unless($unit->organization_id === $organizationId, 404, 'Unité introuvable.');

        return $organizationId;
    }
}
