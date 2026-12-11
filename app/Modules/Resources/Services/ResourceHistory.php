<?php

declare(strict_types=1);

namespace App\Modules\Resources\Services;

use App\Modules\Organizations\Support\OrganizationClock;
use App\Modules\Resources\DTOs\ResourceSnapshot;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\ResourceCost;
use App\Modules\Resources\Models\ResourceQualification;
use App\Modules\Resources\Models\ResourceWorkSchedule;
use App\Modules\Resources\Support\SystemUnits;
use App\Modules\Resources\Support\TrackedCharacteristics;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Arr;

/**
 * Une ressource à un instant donné. Les éléments datés (aptitudes, capacités,
 * horaires, coûts) se lisent au jour de l’instant dans le fuseau de
 * l’organisation, bornes incluses ; les caractéristiques fixes viennent de la
 * version en vigueur.
 */
final class ResourceHistory
{
    public function __construct(
        private readonly ResourceResolver $resolver,
        private readonly CharacteristicVersions $versions,
        private readonly ResourceCapacities $capacities,
    ) {}

    /**
     * @param  bool  $withCosts  faux : `costs` reste vide, sans même lire les coûts
     *
     * @throws ModelNotFoundException ressource absente ou d’une autre organisation
     */
    public function at(ResourceType $type, string $resourceId, string $organizationId, CarbonImmutable $at, bool $withCosts = true): ResourceSnapshot
    {
        $resource = $this->resolver->find($type, $resourceId, $organizationId);
        $timezone = OrganizationClock::timezone($organizationId);
        $local = $at->setTimezone($timezone);
        $day = $local->toDateString();

        $version = $type === ResourceType::HandlingEquipment ? null : $this->versions->at($type, $organizationId, $resourceId, $at);
        $dated = $version === null ? $resource : $this->withVersion($resource, $version);

        return new ResourceSnapshot(
            characteristics: $version ?? $this->currentColumns($resource, $type),
            qualifications: $this->qualifications($type, $resourceId, $organizationId, $day),
            capacities: $this->capacities->of($dated, $local),
            workSlots: $this->workSlots($type, $resourceId, $organizationId, $day),
            costs: $withCosts ? $this->costsOn($type, $resourceId, $organizationId, $day) : [],
            at: $local->toIso8601String(),
            versioned: $version !== null,
        );
    }

    /**
     * Copie en mémoire (jamais enregistrée) dont les colonnes suivies sont
     * celles de la version : `ResourceCapacities` lit les colonnes de capacité.
     *
     * @param  array<string, mixed>  $version
     */
    private function withVersion(Model $resource, array $version): Model
    {
        $copy = $resource->newInstance([], true);
        $copy->setRawAttributes(array_merge($resource->getAttributes(), Arr::only($version, array_values(SystemUnits::COLUMNS))), true);

        return $copy;
    }

    /** @return array<string, mixed> */
    private function currentColumns(Model $resource, ResourceType $type): array
    {
        if (TrackedCharacteristics::for($type) !== []) {
            return TrackedCharacteristics::snapshot($resource, $type);
        }

        return Arr::except($resource->attributesToArray(), ['id', 'organization_id']);
    }

    /** @return list<array<string, mixed>> */
    private function qualifications(ResourceType $type, string $resourceId, string $organizationId, string $day): array
    {
        return $this->validOn(ResourceQualification::inOrganization($organizationId), $type, $resourceId, $day)
            ->with('qualification.valueUnit')->get()
            ->sortBy(fn (ResourceQualification $g) => $g->qualification->code)->values()
            ->map(fn (ResourceQualification $g) => [
                'qualificationId' => $g->qualification_id,
                'code' => $g->qualification->code,
                'name' => $g->qualification->name,
                'kind' => $g->qualification->kind->value,
                'level' => $g->level,
                'value' => $g->value,
                'unit' => $g->qualification->valueUnit?->symbol,
                'validFrom' => $g->valid_from?->toDateString(),
                'validTo' => $g->valid_to?->toDateString(),
            ])->all();
    }

    /** @return list<array<string, mixed>> */
    private function workSlots(ResourceType $type, string $resourceId, string $organizationId, string $day): array
    {
        $rows = $this->validOn(ResourceWorkSchedule::inOrganization($organizationId), $type, $resourceId, $day)
            ->orderBy('weekday')->orderBy('starts_at')->get();

        return $rows->groupBy(fn (ResourceWorkSchedule $r) => ($r->valid_from?->toDateString() ?? '').'|'.($r->valid_to?->toDateString() ?? ''))
            ->map(fn ($group) => [
                'validFrom' => $group->first()->valid_from?->toDateString(),
                'validTo' => $group->first()->valid_to?->toDateString(),
                'slots' => $group->map(fn (ResourceWorkSchedule $r) => [
                    'weekday' => $r->weekday, 'startsAt' => $r->startsAtHm(), 'endsAt' => $r->endsAtHm(),
                ])->values()->all(),
            ])->values()->all();
    }

    /**
     * Coûts valides le jour local `$day` (YYYY-MM-DD), bornes incluses.
     *
     * @return list<array<string, mixed>>
     */
    public function costsOn(ResourceType $type, string $resourceId, string $organizationId, string $day): array
    {
        return $this->validOn(ResourceCost::inOrganization($organizationId), $type, $resourceId, $day)
            ->orderBy('cost_type')->get()
            ->map(fn (ResourceCost $c) => [
                'id' => $c->id,
                'costType' => $c->cost_type,
                'amount' => $c->amount,
                'currencyCode' => $c->currency_code,
                'validFrom' => $c->valid_from?->toDateString(),
                'validTo' => $c->valid_to?->toDateString(),
            ])->all();
    }

    /**
     * @template TModel of Model
     *
     * @param  Builder<TModel>  $query
     * @return Builder<TModel>
     */
    private function validOn(Builder $query, ResourceType $type, string $resourceId, string $day): Builder
    {
        return $query->where('resource_type', $type->value)->where('resource_id', $resourceId)
            ->where(fn ($q) => $q->whereNull('valid_from')->orWhere('valid_from', '<=', $day))
            ->where(fn ($q) => $q->whereNull('valid_to')->orWhere('valid_to', '>=', $day));
    }
}
