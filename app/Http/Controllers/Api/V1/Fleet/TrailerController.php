<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Fleet;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Fleet\ListTrailerRequest;
use App\Http\Requests\Api\V1\Fleet\StoreTrailerRequest;
use App\Http\Requests\Api\V1\Fleet\UpdateTrailerRequest;
use App\Http\Resources\Api\V1\Fleet\TrailerDetailResource;
use App\Http\Resources\Api\V1\Fleet\TrailerListResource;
use App\Modules\Fleet\Actions\CreateTrailerAction;
use App\Modules\Fleet\Actions\DeleteTrailerAction;
use App\Modules\Fleet\Actions\UpdateTrailerAction;
use App\Modules\Fleet\DTOs\CreateTrailerData;
use App\Modules\Fleet\DTOs\UpdateTrailerData;
use App\Modules\Fleet\Exceptions\TrailerStillInUse;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Queries\TrailerListQuery;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Remorques de l'organisation active.
 */
class TrailerController extends Controller
{
    use BuildsAuditContext;

    /**
     * Lister les remorques.
     *
     * Permission requise : `trailers.view`. Recherche sur `code` et
     * `registration_number` ; filtres `providerId`, `trailerTypeId`,
     * `couplingType`, `status` et capacités minimales ; tri sur les capacités,
     * le code, l'immatriculation et le statut.
     */
    public function index(ListTrailerRequest $request, TrailerListQuery $query): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('viewAny', [Trailer::class, $organizationId]);

        $paginator = $query->paginate($request, $organizationId);

        return ApiResponse::paginated($paginator->through(fn (Trailer $t) => new TrailerListResource($t)));
    }

    /**
     * Créer une remorque.
     *
     * Permission requise : `trailers.create`. Le type (et le fournisseur, s'il
     * est donné) doivent appartenir à l'organisation active ; le type d'attelage
     * est obligatoire.
     */
    public function store(StoreTrailerRequest $request, CreateTrailerAction $action): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('create', [Trailer::class, $organizationId]);

        $trailer = $action->execute(
            CreateTrailerData::fromValidated($request->validated()),
            $this->auditContext($request, $organizationId),
        );

        return ApiResponse::created(new TrailerDetailResource($trailer->load(['provider', 'trailerType', 'startDepot', 'endDepot'])));
    }

    /**
     * Consulter une remorque.
     *
     * Permission requise : `trailers.view`. Une remorque hors périmètre renvoie 404.
     */
    public function show(Request $request, Trailer $trailer): JsonResponse
    {
        $this->guardScope($trailer);
        $this->authorize('view', $trailer);

        return ApiResponse::ok(new TrailerDetailResource($trailer->load(['provider', 'trailerType', 'startDepot', 'endDepot'])));
    }

    /**
     * Modifier une remorque.
     *
     * Permission requise : `trailers.update`.
     */
    public function update(UpdateTrailerRequest $request, Trailer $trailer, UpdateTrailerAction $action): JsonResponse
    {
        $organizationId = $this->guardScope($trailer);
        $this->authorize('update', $trailer);

        $updated = $action->execute(
            $trailer,
            UpdateTrailerData::fromValidated($request->validated()),
            $this->auditContext($request, $organizationId),
        );

        return ApiResponse::ok(new TrailerDetailResource($updated->load(['provider', 'trailerType', 'startDepot', 'endDepot'])));
    }

    /**
     * Supprimer une remorque.
     *
     * Permission requise : `trailers.delete`. Refusé en 409 si elle est attelée
     * à une tournée.
     *
     * @response 204
     */
    public function destroy(Request $request, Trailer $trailer, DeleteTrailerAction $action): JsonResponse
    {
        $organizationId = $this->guardScope($trailer);
        $this->authorize('delete', $trailer);

        try {
            $action->execute($trailer, $this->auditContext($request, $organizationId));
        } catch (TrailerStillInUse $exception) {
            return ApiResponse::error($exception->getMessage(), 409);
        }

        return ApiResponse::noContent();
    }

    private function guardScope(Trailer $trailer): string
    {
        $organizationId = $this->requireOrganizationId();
        abort_unless($trailer->organization_id === $organizationId, 404, 'Remorque introuvable.');

        return $organizationId;
    }
}
