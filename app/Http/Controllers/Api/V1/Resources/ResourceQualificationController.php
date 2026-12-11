<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Resources;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Resources\StoreResourceQualificationRequest;
use App\Http\Requests\Api\V1\Resources\UpdateResourceQualificationRequest;
use App\Http\Resources\Api\V1\Resources\ResourceQualificationResource;
use App\Modules\Resources\Actions\GrantQualification;
use App\Modules\Resources\Actions\RevokeQualification;
use App\Modules\Resources\Actions\UpdateGrantedQualification;
use App\Modules\Resources\Data\GrantQualificationData;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\ResourceQualification;
use App\Modules\Resources\Services\ResourceResolver;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Aptitudes attribuées à une ressource (chauffeur, véhicule, remorque, engin) de l'organisation active. */
class ResourceQualificationController extends Controller
{
    use BuildsAuditContext;

    /**
     * Lister les aptitudes d'une ressource.
     *
     * Permission requise : la lecture du type de ressource (`drivers.view`,
     * `vehicles.view`, `trailers.view`, `handling_equipment.view`). Un type
     * inconnu ou une ressource d'une autre organisation renvoie 404.
     */
    public function index(string $resourceType, string $resourceId, ResourceResolver $resolver): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $type = $this->typeOrFail($resourceType);
        $this->authorize('viewFor', [ResourceQualification::class, $type, $organizationId]);
        $resolver->find($type, $resourceId, $organizationId);

        $grants = ResourceQualification::inOrganization($organizationId)->with('qualification.valueUnit')
            ->where('resource_type', $type->value)->where('resource_id', $resourceId)
            ->orderBy('qualification_id')->orderBy('valid_from')->get();

        return ApiResponse::ok(ResourceQualificationResource::collection($grants));
    }

    /**
     * Attribuer une aptitude. Permission requise : `resources.qualifications.grant`.
     *
     * Refusé en 422 si l'aptitude ne vise pas ce type de ressource, si le
     * niveau ou la valeur ne convient pas, ou si la période en chevauche une autre.
     */
    public function store(StoreResourceQualificationRequest $request, string $resourceType, string $resourceId, GrantQualification $action): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $type = $this->typeOrFail($resourceType);
        $this->authorize('grant', [ResourceQualification::class, $organizationId]);

        $grant = $action->execute($type, $resourceId, GrantQualificationData::fromValidated($request->validated()), $this->auditContext($request, $organizationId));

        return ApiResponse::created(new ResourceQualificationResource($grant->load('qualification.valueUnit')));
    }

    /** Modifier une attribution. Permission requise : `resources.qualifications.grant`. */
    public function update(UpdateResourceQualificationRequest $request, ResourceQualification $resourceQualification, UpdateGrantedQualification $action): JsonResponse
    {
        $organizationId = $this->guardScope($resourceQualification);
        $this->authorize('update', $resourceQualification);

        $grant = $action->execute($resourceQualification, $request->validated(), $this->auditContext($request, $organizationId));

        return ApiResponse::ok(new ResourceQualificationResource($grant->load('qualification.valueUnit')));
    }

    /**
     * Retirer une attribution. Permission requise : `resources.qualifications.grant`.
     *
     * @response 204
     */
    public function destroy(Request $request, ResourceQualification $resourceQualification, RevokeQualification $action): JsonResponse
    {
        $organizationId = $this->guardScope($resourceQualification);
        $this->authorize('delete', $resourceQualification);

        $action->execute($resourceQualification, $this->auditContext($request, $organizationId));

        return ApiResponse::noContent();
    }

    private function typeOrFail(string $value): ResourceType
    {
        return ResourceType::tryFrom($value) ?? abort(404, 'Type de ressource introuvable.');
    }

    private function guardScope(ResourceQualification $grant): string
    {
        $organizationId = $this->requireOrganizationId();
        abort_unless($grant->organization_id === $organizationId, 404, 'Attribution introuvable.');

        return $organizationId;
    }
}
