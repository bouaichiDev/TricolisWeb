<?php

declare(strict_types=1);

namespace App\Modules\Resources\Services\Availability;

use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Services\TourWindow;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Tournées (non annulées, terminées comprises) où des ressources sont engagées et dont la fenêtre recoupe
 * `[from, to)`. Deux requêtes au plus pour tout un lot : les tournées, puis la table de liaison.
 */
final class BusyTours
{
    /**
     * @param  list<string>  $ids
     * @return array<string, list<array{label: string, from: CarbonImmutable, to: CarbonImmutable}>> par ressource, bornes recoupées
     */
    public function load(ResourceType $type, array $ids, string $organizationId, CarbonImmutable $from, CarbonImmutable $to, ?string $ignoreTourId = null): array
    {
        $tours = Tour::query()->where('organization_id', $organizationId)
            ->where('status', '!=', TourStatus::CANCELLED->value)
            ->when($ignoreTourId !== null, fn (Builder $q) => $q->where('id', '!=', $ignoreTourId))
            // Préfiltre large sur la date (heures murales décalables d'un jour) ; la fenêtre exacte tranche ensuite.
            ->whereBetween('tour_date', [$from->utc()->subDays(2)->toDateString(), $to->utc()->addDays(2)->toDateString()])
            ->where(fn (Builder $q) => TourInvolvement::constrain($q, $type, $ids))
            ->orderBy('tour_date')->orderBy('tour_number')->get()
            ->filter(fn (Tour $tour): bool => $this->overlaps($tour, $from, $to));

        if ($tours->isEmpty()) {
            return [];
        }

        $found = [];
        $members = $this->members($type, $tours->modelKeys(), $ids);
        foreach ($tours as $tour) {
            [$start, $end] = TourWindow::of($tour, $from->getTimezone()->getName());
            $conflict = ['label' => $tour->tour_number, 'from' => $start > $from ? $start : $from, 'to' => $end < $to ? $end : $to];

            foreach ($this->resourcesOf($tour, $type, $ids, $members[$tour->id] ?? []) as $resourceId) {
                $found[$resourceId][] = $conflict;
            }
        }

        return $found;
    }

    private function overlaps(Tour $tour, CarbonImmutable $from, CarbonImmutable $to): bool
    {
        [$start, $end] = TourWindow::of($tour, $from->getTimezone()->getName());

        return $start < $to && $end > $from;
    }

    /**
     * @param  list<string>  $tourIds
     * @param  list<string>  $ids
     * @return array<string, list<string>> ressources de la table de liaison, par tournée
     */
    private function members(ResourceType $type, array $tourIds, array $ids): array
    {
        $pivot = TourInvolvement::pivot($type);
        if ($pivot === null) {
            return [];
        }

        $byTour = [];
        foreach (DB::table($pivot[0])->whereIn('tour_id', $tourIds)->whereIn($pivot[1], $ids)->get(['tour_id', $pivot[1]]) as $row) {
            $byTour[$row->tour_id][] = $row->{$pivot[1]};
        }

        return $byTour;
    }

    /**
     * @param  list<string>  $ids
     * @param  list<string>  $members
     * @return list<string>
     */
    private function resourcesOf(Tour $tour, ResourceType $type, array $ids, array $members): array
    {
        $direct = TourInvolvement::directColumn($type);
        $own = $direct !== null && in_array($tour->{$direct}, $ids, true) ? [$tour->{$direct}] : [];

        return array_values(array_unique([...$own, ...$members]));
    }
}
