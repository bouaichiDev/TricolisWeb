<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Resources;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Resources\StoreUnavailabilityRequest;
use App\Http\Requests\Api\V1\Resources\UpdateUnavailabilityRequest;
use App\Http\Resources\Api\V1\Resources\ResourceUnavailabilityResource;
use App\Modules\Resources\Actions\CancelUnavailability;
use App\Modules\Resources\Actions\DeclareUnavailability;
use App\Modules\Resources\Actions\UpdateUnavailability;
use App\Modules\Resources\Data\UnavailabilityData;
use App\Modules\Resources\DTOs\UnavailabilityOutcome;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\ResourceUnavailability;
use App\Modules\Resources\Services\ResourceResolver;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Indisponibilités exceptionnelles (congé, maladie, entretien, panne) d'une ressource de l'organisation active. */
class UnavailabilityController extends Controller
{
    use BuildsAuditContext;

    /**
     * Lister les indisponibilités d'une ressource, annulées comprises (`cancelledAt`), par début.
     *
     * Permission requise : `resources.availability.view` ET la lecture du type de ressource.
     */
    public function index(string $resourceType, string $resourceId, ResourceResolver $resolver): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $type = $this->typeOrFail($resourceType);
        $this->authorize('viewFor', [ResourceUnavailability::class, $type, $organizationId]);
        $resolver->find($type, $resourceId, $organizationId);

        $rows = ResourceUnavailability::inOrganization($organizationId)->with('reason')
            ->where('resource_type', $type->value)->where('resource_id', $resourceId)->orderBy('starts_at')->get();

        return ApiResponse::ok(ResourceUnavailabilityResource::collection($rows));
    }

    /**
     * Déclarer une indisponibilité. Permission requise : `resources.availability.manage` et la lecture du type.
     *
     * Acceptée même si la ressource est sur une tournée : `meta.affectedTours` liste celles qui sont touchées.
     * 422 si la fin n'est pas après le début, si le motif n'est pas de l'organisation ou en cas de chevauchement.
     */
    public function store(StoreUnavailabilityRequest $request, string $resourceType, string $resourceId, ResourceResolver $resolver, DeclareUnavailability $action): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $type = $this->typeOrFail($resourceType);
        $this->authorize('manageFor', [ResourceUnavailability::class, $type, $organizationId]);
        $resolver->find($type, $resourceId, $organizationId);

        $outcome = $action->execute($type, $resourceId, UnavailabilityData::fromValidated($request->validated()), $this->auditContext($request, $organizationId));

        return ApiResponse::created($this->present($outcome), ['affectedTours' => $outcome->affectedTours]);
    }

    /** Modifier une indisponibilité non annulée. Permission requise : `resources.availability.manage` et la lecture du type. */
    public function update(UpdateUnavailabilityRequest $request, ResourceUnavailability $resourceUnavailability, UpdateUnavailability $action): JsonResponse
    {
        $organizationId = $this->guardScope($resourceUnavailability);
        $this->authorize('manageFor', [ResourceUnavailability::class, ResourceType::from($resourceUnavailability->resource_type), $organizationId]);

        $outcome = $action->execute($resourceUnavailability, $request->validated(), $this->auditContext($request, $organizationId));

        return ApiResponse::ok($this->present($outcome), ['affectedTours' => $outcome->affectedTours]);
    }

    /** Annuler (sans supprimer) une indisponibilité. Permission requise : `resources.availability.manage` et la lecture du type. */
    public function cancel(Request $request, ResourceUnavailability $resourceUnavailability, CancelUnavailability $action): JsonResponse
    {
        $organizationId = $this->guardScope($resourceUnavailability);
        $this->authorize('manageFor', [ResourceUnavailability::class, ResourceType::from($resourceUnavailability->resource_type), $organizationId]);

        $cancelled = $action->execute($resourceUnavailability, $this->auditContext($request, $organizationId));

        return ApiResponse::ok(new ResourceUnavailabilityResource($cancelled->load('reason')));
    }

    private function present(UnavailabilityOutcome $outcome): ResourceUnavailabilityResource
    {
        return new ResourceUnavailabilityResource($outcome->unavailability->load('reason'));
    }

    private function typeOrFail(string $value): ResourceType
    {
        return ResourceType::tryFrom($value) ?? abort(404, 'Type de ressource introuvable.');
    }

    private function guardScope(ResourceUnavailability $row): string
    {
        $organizationId = $this->requireOrganizationId();
        abort_unless($row->organization_id === $organizationId, 404, 'Indisponibilité introuvable.');

        return $organizationId;
    }
}
