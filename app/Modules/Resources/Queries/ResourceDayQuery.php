<?php

declare(strict_types=1);

namespace App\Modules\Resources\Queries;

use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\ResourceWorkSchedule;
use App\Modules\Resources\Services\Availability\BusyTours;
use App\Modules\Resources\Services\Availability\ScheduleCoverage;
use App\Modules\Resources\Services\Availability\UnavailabilityLookup;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Model;

/**
 * Journée d'une ressource pour l'écran de planification : plages de travail, indisponibilités, tournées et
 * disponibilité « maintenant ». 4 requêtes au plus quel que soit le nombre de ressources (liste, plages,
 * indisponibilités, tournées), en réutilisant les chargeurs de `Availability`. Le fuseau est fourni par l'appelant.
 *
 * `availableNow` : si le jour est aujourd'hui (fuseau de l'organisation), évalué à l'instant présent (dans une
 * plage ou jour sans contrainte, ni indisponible, ni en tournée) ; sinon, jour travaillé (une plage ce jour-là, ou
 * aucun horaire valide) sans indisponibilité ce jour-là. Les tournées sont alors ignorées.
 */
final readonly class ResourceDayQuery
{
    public function __construct(
        private ScheduleCoverage $schedules,
        private UnavailabilityLookup $unavailabilities,
        private BusyTours $busy,
    ) {}

    /**
     * @param  CarbonImmutable  $day  minuit local du jour demandé
     * @param  ?string  $depotId  ne garde que les ressources rattachées à ce dépôt (`depot_id` pour les engins de manutention)
     * @return list<array<string, mixed>>
     */
    public function forDay(ResourceType $type, string $organizationId, CarbonImmutable $day, string $timezone, ?string $depotId = null): array
    {
        $resources = $this->resources($type, $organizationId, $depotId);
        if ($resources === []) {
            return [];
        }

        $day = $day->setTimezone($timezone)->startOfDay();
        $end = CarbonImmutable::parse($day->addDay()->toDateString(), $timezone);
        $ids = array_map(fn (array $row): string => $row['id'], $resources);
        $schedules = $this->schedules->load($type, $ids, $day, $end);
        $unavailable = $this->unavailabilities->load($type, $ids, $day, $end);
        $tours = $this->busy->load($type, $ids, $organizationId, $day, $end);
        $now = CarbonImmutable::now($timezone);
        $isToday = $now->toDateString() === $day->toDateString();

        $rows = [];
        foreach ($resources as $resource) {
            $id = $resource['id'];
            $mine = $schedules[$id] ?? [];
            $available = $isToday
                ? $this->availableAt($now, $mine, $unavailable[$id] ?? [], $tours[$id] ?? [])
                : $this->availableOn($day, $end, $mine, $unavailable[$id] ?? []);

            $rows[] = [
                'resourceType' => $type->value, 'resourceId' => $id, 'code' => $resource['code'], 'name' => $resource['name'],
                'workSlots' => array_map(fn (array $slot): array => $this->span($slot['from'], $slot['to'], $timezone), $this->schedules->workSlots($mine, $day, $end)),
                'unavailabilities' => array_map(fn (array $item): array => $this->span($item['start'], $item['end'], $timezone) + ['reason' => $item['label']], $unavailable[$id] ?? []),
                'tours' => array_map(fn (array $item): array => ['tourId' => $item['id'], 'tourNumber' => $item['label']] + $this->span($item['start'], $item['end'], $timezone), $tours[$id] ?? []),
                'availableNow' => $available,
            ];
        }

        return $rows;
    }

    /** @return list<array{id: string, code: string, name: string}> tous les enregistrements du type, tels que son index les liste */
    private function resources(ResourceType $type, string $organizationId, ?string $depotId): array
    {
        $label = in_array($type, [ResourceType::Vehicle, ResourceType::Trailer], true) ? 'registration_number' : 'name';
        $class = $type->modelClass();

        return $class::query()->where('organization_id', $organizationId)
            ->when($depotId !== null, fn ($query) => $query->where($type === ResourceType::HandlingEquipment ? 'depot_id' : 'start_depot_id', $depotId))
            ->orderBy('code')->orderBy('id')
            ->get(['id', 'code', $label])->map(fn (Model $model): array => [
                'id' => (string) $model->getKey(), 'code' => (string) $model->getAttribute('code'), 'name' => (string) $model->getAttribute($label),
            ])->all();
    }

    /**
     * @param  list<ResourceWorkSchedule>  $schedules
     * @param  list<array{start: CarbonImmutable, end: CarbonImmutable}>  $unavailable
     * @param  list<array{start: CarbonImmutable, end: CarbonImmutable}>  $tours
     */
    private function availableAt(CarbonImmutable $now, array $schedules, array $unavailable, array $tours): bool
    {
        $covering = fn (array $item): bool => $item['start'] <= $now && $now < $item['end'];

        return $this->schedules->uncovered($schedules, $now, $now->addSecond()) === []
            && array_filter($unavailable, $covering) === [] && array_filter($tours, $covering) === [];
    }

    /**
     * @param  list<ResourceWorkSchedule>  $schedules
     * @param  list<mixed>  $unavailable
     */
    private function availableOn(CarbonImmutable $day, CarbonImmutable $end, array $schedules, array $unavailable): bool
    {
        $startsThatDay = array_filter($this->schedules->workSlots($schedules, $day, $end), fn (array $slot): bool => $slot['from']->toDateString() === $day->toDateString());
        $working = $startsThatDay !== [] || $this->schedules->uncovered($schedules, $day, $end) === [];

        return $working && $unavailable === [];
    }

    /** @return array{from: string, to: string} */
    private function span(CarbonImmutable $from, CarbonImmutable $to, string $timezone): array
    {
        return ['from' => $from->setTimezone($timezone)->toIso8601String(), 'to' => $to->setTimezone($timezone)->toIso8601String()];
    }
}
