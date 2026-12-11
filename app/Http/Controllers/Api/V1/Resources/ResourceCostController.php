<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Resources;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Resources\StoreResourceCostRequest;
use App\Http\Requests\Api\V1\Resources\UpdateResourceCostRequest;
use App\Http\Resources\Api\V1\Resources\ResourceCostResource;
use App\Modules\Resources\Actions\RemoveResourceCost;
use App\Modules\Resources\Actions\SetResourceCost;
use App\Modules\Resources\Actions\UpdateResourceCost;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\ResourceCost;
use App\Modules\Resources\Services\ResourceResolver;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Coûts datés d’une ressource de l’organisation active. */
class ResourceCostController extends Controller
{
    use BuildsAuditContext;

    /**
     * Lister les coûts d’une ressource.
     *
     * Permission requise : `resources.costs.view` ET la lecture du type de
     * ressource. Un type inconnu ou une ressource d’une autre organisation
     * renvoie 404.
     */
    public function index(string $resourceType, string $resourceId, ResourceResolver $resolver): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $type = $this->typeOrFail($resourceType);
        $this->authorize('viewFor', [ResourceCost::class, $type, $organizationId]);
        $resolver->find($type, $resourceId, $organizationId);

        $costs = ResourceCost::inOrganization($organizationId)
            ->where('resource_type', $type->value)->where('resource_id', $resourceId)
            ->orderBy('cost_type')->orderBy('valid_from')->get();

        return ApiResponse::ok(ResourceCostResource::collection($costs));
    }

    /**
     * Poser un coût. Permission requise : `resources.costs.manage` ET la lecture du type de ressource.
     *
     * 422 si la devise n’est pas celle de l’organisation, si le montant est
     * négatif ou si la période chevauche un autre coût du même type.
     */
    public function store(StoreResourceCostRequest $request, string $resourceType, string $resourceId, ResourceResolver $resolver, SetResourceCost $action): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $type = $this->typeOrFail($resourceType);
        $this->authorize('manageFor', [ResourceCost::class, $type, $organizationId]);
        $resource = $resolver->find($type, $resourceId, $organizationId);

        $cost = $action->execute($type, $resource, $request->validated(), $this->auditContext($request, $organizationId));

        return ApiResponse::created(new ResourceCostResource($cost));
    }

    /** Modifier un coût (montant, devise, période). Le type de coût ne change pas : 422 sur `costType`. */
    public function update(UpdateResourceCostRequest $request, ResourceCost $resourceCost, UpdateResourceCost $action): JsonResponse
    {
        $organizationId = $this->guardScope($resourceCost);
        $this->authorize('update', $resourceCost);

        $cost = $action->execute($resourceCost, $request->validated(), $this->auditContext($request, $organizationId));

        return ApiResponse::ok(new ResourceCostResource($cost));
    }

    /**
     * Retirer un coût (suppression définitive, tracée dans l’audit).
     *
     * @response 204
     */
    public function destroy(Request $request, ResourceCost $resourceCost, RemoveResourceCost $action): JsonResponse
    {
        $organizationId = $this->guardScope($resourceCost);
        $this->authorize('delete', $resourceCost);

        $action->execute($resourceCost, $this->auditContext($request, $organizationId));

        return ApiResponse::noContent();
    }

    private function typeOrFail(string $value): ResourceType
    {
        return ResourceType::tryFrom($value) ?? abort(404, 'Type de ressource introuvable.');
    }

    private function guardScope(ResourceCost $cost): string
    {
        $organizationId = $this->requireOrganizationId();
        abort_unless($cost->organization_id === $organizationId, 404, 'Coût introuvable.');

        return $organizationId;
    }
}
