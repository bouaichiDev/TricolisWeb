<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Resources;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Resources\StoreResourceCapacityRequest;
use App\Http\Requests\Api\V1\Resources\UpdateResourceCapacityRequest;
use App\Http\Resources\Api\V1\Resources\ResourceCapacityResource;
use App\Modules\Resources\Actions\RemoveResourceCapacity;
use App\Modules\Resources\Actions\SetResourceCapacity;
use App\Modules\Resources\Actions\UpdateResourceCapacity;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\ResourceCapacity;
use App\Modules\Resources\Services\ResourceResolver;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Capacités d’une ressource (chauffeur, véhicule, remorque) de l’organisation active. */
class ResourceCapacityController extends Controller
{
    use BuildsAuditContext;

    /**
     * Lister les capacités d’une ressource.
     *
     * Permission requise : la lecture du type de ressource (`drivers.view`,
     * `vehicles.view` ou `trailers.view`). Un type inconnu ou une ressource
     * d’une autre organisation renvoie 404.
     */
    public function index(string $resourceType, string $resourceId, ResourceResolver $resolver): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $type = $this->typeOrFail($resourceType);
        $this->authorize('viewFor', [ResourceCapacity::class, $type, $organizationId]);
        $resolver->find($type, $resourceId, $organizationId);

        $capacities = ResourceCapacity::inOrganization($organizationId)->with('unit')
            ->where('resource_type', $type->value)->where('resource_id', $resourceId)
            ->orderBy('unit_id')->orderBy('valid_from')->get();

        return ApiResponse::ok(ResourceCapacityResource::collection($capacities));
    }

    /**
     * Poser une capacité. Permission requise : `resources.capacities.manage` et la lecture du type.
     *
     * Refusé en 422 pour `kg`, `m3`, `pallet` et `floor_m` sur un véhicule ou
     * une remorque (fiche), et en cas de chevauchement avec une autre période.
     */
    public function store(StoreResourceCapacityRequest $request, string $resourceType, string $resourceId, ResourceResolver $resolver, SetResourceCapacity $action): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $type = $this->typeOrFail($resourceType);
        $this->authorize('manageFor', [ResourceCapacity::class, $type, $organizationId]);
        $resource = $resolver->find($type, $resourceId, $organizationId);

        $capacity = $action->execute($type, $resource, $request->validated(), $this->auditContext($request, $organizationId));

        return ApiResponse::created(new ResourceCapacityResource($capacity->load('unit')));
    }

    /** Modifier une capacité. Permission requise : `resources.capacities.manage` et la lecture du type. */
    public function update(UpdateResourceCapacityRequest $request, ResourceCapacity $resourceCapacity, UpdateResourceCapacity $action): JsonResponse
    {
        $organizationId = $this->guardScope($resourceCapacity);
        $this->authorize('update', $resourceCapacity);

        $capacity = $action->execute($resourceCapacity, $request->validated(), $this->auditContext($request, $organizationId));

        return ApiResponse::ok(new ResourceCapacityResource($capacity->load('unit')));
    }

    /**
     * Retirer une capacité. Permission requise : `resources.capacities.manage` et la lecture du type.
     *
     * @response 204
     */
    public function destroy(Request $request, ResourceCapacity $resourceCapacity, RemoveResourceCapacity $action): JsonResponse
    {
        $organizationId = $this->guardScope($resourceCapacity);
        $this->authorize('delete', $resourceCapacity);

        $action->execute($resourceCapacity, $this->auditContext($request, $organizationId));

        return ApiResponse::noContent();
    }

    private function typeOrFail(string $value): ResourceType
    {
        return ResourceType::tryFrom($value) ?? abort(404, 'Type de ressource introuvable.');
    }

    private function guardScope(ResourceCapacity $capacity): string
    {
        $organizationId = $this->requireOrganizationId();
        abort_unless($capacity->organization_id === $organizationId, 404, 'Capacité introuvable.');

        return $organizationId;
    }
}
