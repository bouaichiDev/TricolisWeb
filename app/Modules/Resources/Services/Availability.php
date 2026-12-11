<?php

declare(strict_types=1);

namespace App\Modules\Resources\Services;

use App\Modules\Organizations\Support\OrganizationClock;
use App\Modules\Resources\DTOs\AvailabilityResult;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Services\Availability\BusyTours;
use App\Modules\Resources\Services\Availability\ScheduleCoverage;
use App\Modules\Resources\Services\Availability\UnavailabilityLookup;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Model;

/**
 * Disponibilité d'une ressource sur `[from, to)` (demi-ouvert : deux intervalles qui se touchent ne se recoupent pas).
 *
 * Trois causes de conflit : `outside_schedule` (hors plages hebdomadaires), `unavailable` (indisponibilité non
 * annulée) et `busy` (autre tournée non annulée). `holiday` est réservé, jamais émis. Les bornes des conflits
 * sont rendues dans le fuseau de l'organisation de la ressource.
 *
 * `checkMany` traite un lot de ressources d’un même type et d’une même organisation en 3 requêtes au plus, quel que
 * soit leur nombre : plages, indisponibilités (motif compris), tournées (équipage, remorques et engins compris).
 * Le fuseau se lit en base (1 requête de plus) sauf si l’appelant le fournit via `$timezone`.
 */
final readonly class Availability
{
    public function __construct(
        private ScheduleCoverage $schedules,
        private UnavailabilityLookup $unavailabilities,
        private BusyTours $busy,
    ) {}

    public function check(ResourceType $type, Model $resource, CarbonImmutable $from, CarbonImmutable $to, ?string $ignoreTourId = null, ?string $timezone = null): AvailabilityResult
    {
        return $this->checkMany($type, [$resource], $from, $to, $ignoreTourId, $timezone)[(string) $resource->getKey()];
    }

    /**
     * @param  iterable<Model>  $resources  même type, même organisation
     * @return array<string, AvailabilityResult> par identifiant de ressource
     */
    public function checkMany(ResourceType $type, iterable $resources, CarbonImmutable $from, CarbonImmutable $to, ?string $ignoreTourId = null, ?string $timezone = null): array
    {
        $ids = [];
        $organizationId = null;
        foreach ($resources as $resource) {
            $ids[] = (string) $resource->getKey();
            $organizationId ??= $resource->getAttribute('organization_id');
        }
        if ($ids === []) {
            return [];
        }

        $timezone ??= OrganizationClock::timezone($organizationId);
        [$from, $to] = [$from->setTimezone($timezone), $to->setTimezone($timezone)];
        $schedules = $this->schedules->load($type, $ids, $from, $to);
        $unavailable = $this->unavailabilities->load($type, $ids, $from, $to);
        $busy = $this->busy->load($type, $ids, (string) $organizationId, $from, $to, $ignoreTourId);

        $results = [];
        foreach ($ids as $id) {
            $gaps = $this->schedules->uncovered($schedules[$id] ?? [], $from, $to);
            $outside = array_map(fn (array $gap): array => ['label' => 'hors horaires de travail', ...$gap], $gaps);
            $conflicts = [
                ...$this->render('outside_schedule', $outside, $timezone),
                ...$this->render('unavailable', $unavailable[$id] ?? [], $timezone),
                ...$this->render('busy', $busy[$id] ?? [], $timezone),
            ];
            $results[$id] = AvailabilityResult::of($conflicts);
        }

        return $results;
    }

    /**
     * @param  list<array{label: string, from: CarbonImmutable, to: CarbonImmutable}>  $items
     * @return list<array{kind: string, label: string, from: string, to: string}>
     */
    private function render(string $kind, array $items, string $timezone): array
    {
        return array_map(fn (array $item): array => [
            'kind' => $kind, 'label' => $item['label'],
            'from' => $item['from']->setTimezone($timezone)->toIso8601String(), 'to' => $item['to']->setTimezone($timezone)->toIso8601String(),
        ], $items);
    }
}
