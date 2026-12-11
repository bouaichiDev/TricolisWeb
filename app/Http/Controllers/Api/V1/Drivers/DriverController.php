<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Drivers;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Drivers\ListDriverRequest;
use App\Http\Requests\Api\V1\Drivers\StoreDriverRequest;
use App\Http\Requests\Api\V1\Drivers\UpdateDriverRequest;
use App\Http\Resources\Api\V1\Drivers\DriverDetailResource;
use App\Http\Resources\Api\V1\Drivers\DriverListResource;
use App\Modules\Drivers\Actions\CreateDriverAction;
use App\Modules\Drivers\Actions\DeleteDriverAction;
use App\Modules\Drivers\Actions\UpdateDriverAction;
use App\Modules\Drivers\DTOs\CreateDriverData;
use App\Modules\Drivers\DTOs\UpdateDriverData;
use App\Modules\Drivers\Exceptions\DriverStillInTeam;
use App\Modules\Drivers\Exceptions\DriverStillInTourCrew;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Drivers\Queries\DriverListQuery;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Chauffeurs des fournisseurs de l'organisation active.
 *
 * Le chauffeur porte son `organization_id` : `guardScope` le compare
 * directement à l'organisation active, sans passer par le fournisseur.
 */
class DriverController extends Controller
{
    use BuildsAuditContext;

    /**
     * Lister les chauffeurs.
     *
     * Permission requise : `drivers.view`. Recherche sur `code` et `name` ;
     * filtres `providerId`, `addressId`, `contactId`, `status` ; tri sur
     * `code`, `name`, `status`.
     */
    public function index(ListDriverRequest $request, DriverListQuery $query): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('viewAny', [Driver::class, $organizationId]);

        $paginator = $query->paginate($request, $organizationId);

        return ApiResponse::paginated($paginator->through(fn (Driver $d) => new DriverListResource($d)));
    }

    /**
     * Créer un chauffeur.
     *
     * Permission requise : `drivers.create`. Le fournisseur doit appartenir à
     * l'organisation active, qui devient celle du chauffeur. Le code est unique
     * chez le fournisseur.
     */
    public function store(StoreDriverRequest $request, CreateDriverAction $action): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('create', [Driver::class, $organizationId]);

        $driver = $action->execute(
            CreateDriverData::fromValidated($request->validated()),
            $this->auditContext($request, $organizationId),
        );

        return ApiResponse::created(new DriverDetailResource($driver->load(['provider', 'startDepot', 'endDepot'])));
    }

    /**
     * Consulter un chauffeur.
     *
     * Permission requise : `drivers.view`. Un chauffeur hors périmètre renvoie
     * 404.
     */
    public function show(Request $request, Driver $driver): JsonResponse
    {
        $this->guardScope($driver);
        $this->authorize('view', $driver);

        return ApiResponse::ok(new DriverDetailResource($driver->load([
            'provider', 'address', 'contact', 'user', 'startDepot', 'endDepot',
            'membership' => fn ($membership) => $membership->where('organization_id', $driver->organization_id),
        ])));
    }

    /**
     * Modifier un chauffeur.
     *
     * Permission requise : `drivers.update`. Réaffecter le chauffeur reste
     * possible, mais seulement vers un fournisseur de la même organisation.
     */
    public function update(UpdateDriverRequest $request, Driver $driver, UpdateDriverAction $action): JsonResponse
    {
        $organizationId = $this->guardScope($driver);
        $this->authorize('update', $driver);

        $updated = $action->execute(
            $driver,
            UpdateDriverData::fromValidated($request->validated()),
            $this->auditContext($request, $organizationId),
        );

        return ApiResponse::ok(new DriverDetailResource($updated->load(['provider', 'startDepot', 'endDepot'])));
    }

    /**
     * Supprimer un chauffeur.
     *
     * Permission requise : `drivers.delete`.
     *
     * @response 204
     */
    public function destroy(Request $request, Driver $driver, DeleteDriverAction $action): JsonResponse
    {
        $organizationId = $this->guardScope($driver);
        $this->authorize('delete', $driver);

        try {
            $action->execute($driver, $this->auditContext($request, $organizationId));
        } catch (DriverStillInTeam|DriverStillInTourCrew $exception) {
            return ApiResponse::error($exception->getMessage(), 409);
        }

        return ApiResponse::noContent();
    }

    private function guardScope(Driver $driver): string
    {
        $organizationId = $this->requireOrganizationId();
        abort_unless($driver->organization_id === $organizationId, 404, 'Chauffeur introuvable.');

        return $organizationId;
    }
}
