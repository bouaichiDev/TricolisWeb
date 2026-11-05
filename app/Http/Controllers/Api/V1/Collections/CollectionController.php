<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Collections;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Collections\ListCollectionRequest;
use App\Http\Requests\Api\V1\Collections\SaveCollectionRequest;
use App\Http\Resources\Api\V1\Collections\CollectionResource;
use App\Modules\Collections\Actions\SaveCollection;
use App\Modules\Collections\Exceptions\CollectionConflict;
use App\Modules\Collections\Models\OrderServiceCollection;
use App\Modules\Collections\Queries\CollectionListQuery;
use App\Modules\Orders\Models\OrderService;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;

/**
 * Encaissements attendus sur un service. Lire : `collections.view`. Fixer l'attendu : `collections.manage`. Un service ou
 * un encaissement d'une autre organisation répond 404 ; l'attendu ne passe pas sous ce qui est déjà déclaré ou validé (409).
 */
class CollectionController extends Controller
{
    use BuildsAuditContext;

    public function index(ListCollectionRequest $request, CollectionListQuery $query): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('viewAny', [OrderServiceCollection::class, $organizationId]);

        return ApiResponse::paginated($query->collections($request, $organizationId)->through(static fn (OrderServiceCollection $collection) => new CollectionResource($collection)));
    }

    public function show(OrderServiceCollection $collection): JsonResponse
    {
        abort_unless($collection->organization_id === $this->requireOrganizationId(), 404, 'Encaissement introuvable.');
        $this->authorize('view', $collection);

        return ApiResponse::ok(new CollectionResource($collection->load(CollectionListQuery::RELATIONS)));
    }

    /**
     * Créer (201) ou corriger (200) l'encaissement attendu d'un service.
     *
     * 409 si l'attendu passerait sous ce qui est déjà déclaré ou validé, ou si la devise change alors que des montants existent.
     */
    public function save(SaveCollectionRequest $request, OrderService $orderService, SaveCollection $action): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        abort_unless($orderService->order()->where('organization_id', $organizationId)->exists(), 404, 'Service introuvable.');
        $this->authorize('manage', [OrderServiceCollection::class, $organizationId]);
        $existed = OrderServiceCollection::where('order_service_id', $orderService->id)->exists();

        try {
            $collection = $action->execute($orderService, $request->validated(), $this->auditContext($request, $organizationId));
        } catch (CollectionConflict $conflict) {
            return ApiResponse::error($conflict->getMessage(), 409);
        }
        $resource = new CollectionResource($collection->load(CollectionListQuery::RELATIONS));

        return $existed ? ApiResponse::ok($resource) : ApiResponse::created($resource);
    }
}
