<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Resources;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Resources\SyncWorkScheduleRequest;
use App\Modules\Resources\Actions\SyncWorkSchedule;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\ResourceWorkSchedule;
use App\Modules\Resources\Services\ResourceResolver;
use App\Modules\Resources\Support\ValidityPeriod;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;

/** Horaires de travail d'une ressource de l'organisation active. */
class WorkScheduleController extends Controller
{
    use BuildsAuditContext;

    /**
     * Lire les horaires d'une ressource, groupés par période de validité.
     *
     * Permission requise : `resources.availability.view` ET la lecture du type
     * de ressource. Un type inconnu ou une ressource d'une autre organisation
     * renvoie 404. Périodes triées par début (sans début d'abord), plages par
     * jour puis heure de début.
     */
    public function show(string $resourceType, string $resourceId, ResourceResolver $resolver): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $type = $this->typeOrFail($resourceType);
        $this->authorize('viewFor', [ResourceWorkSchedule::class, $type, $organizationId]);
        $resolver->find($type, $resourceId, $organizationId);

        return ApiResponse::ok($this->grouped($type, $resourceId, $organizationId));
    }

    /**
     * Remplacer l'horaire d'une période. Permission requise : `resources.availability.manage` et la lecture du type.
     *
     * Les heures sont murales (fuseau de l'organisation) ; une plage dont la fin
     * est inférieure ou égale au début passe minuit. Une période identique remplace
     * l'horaire existant, une liste vide le supprime, une période qui en chevauche
     * une autre renvoie 422 sur `slots`.
     */
    public function update(SyncWorkScheduleRequest $request, string $resourceType, string $resourceId, ResourceResolver $resolver, SyncWorkSchedule $action): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $type = $this->typeOrFail($resourceType);
        $this->authorize('manageFor', [ResourceWorkSchedule::class, $type, $organizationId]);
        $resolver->find($type, $resourceId, $organizationId);

        $period = ValidityPeriod::fromNullable($request->validated('validFrom'), $request->validated('validTo'));
        $action->execute($type, $resourceId, $period, $request->validated('slots'), $this->auditContext($request, $organizationId));

        return ApiResponse::ok($this->grouped($type, $resourceId, $organizationId));
    }

    /** @return list<array{validFrom: string|null, validTo: string|null, slots: list<array{weekday: int, startsAt: string, endsAt: string}>}> */
    private function grouped(ResourceType $type, string $resourceId, string $organizationId): array
    {
        $rows = ResourceWorkSchedule::inOrganization($organizationId)
            ->where('resource_type', $type->value)->where('resource_id', $resourceId)
            ->orderByRaw('valid_from is not null')->orderBy('valid_from')->orderBy('weekday')->orderBy('starts_at')->get();

        return $rows->groupBy(fn (ResourceWorkSchedule $r) => ($r->valid_from?->toDateString() ?? '').'|'.($r->valid_to?->toDateString() ?? ''))
            ->map(fn ($group) => [
                'validFrom' => $group->first()->valid_from?->toDateString(),
                'validTo' => $group->first()->valid_to?->toDateString(),
                'slots' => $group->map(fn (ResourceWorkSchedule $r) => [
                    'weekday' => $r->weekday, 'startsAt' => $r->startsAtHm(), 'endsAt' => $r->endsAtHm(),
                ])->values()->all(),
            ])->values()->all();
    }

    private function typeOrFail(string $value): ResourceType
    {
        return ResourceType::tryFrom($value) ?? abort(404, 'Type de ressource introuvable.');
    }
}
