<?php

declare(strict_types=1);

namespace App\Modules\Resources\Services;

use App\Modules\Organizations\Support\OrganizationClock;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Services\Availability\TourInvolvement;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;

/** Tournées ni annulées ni terminées où la ressource est engagée et dont la fenêtre recoupe l'intervalle. */
final class AffectedTours
{
    /** @return list<array{tourId: string, tourNumber: string}> */
    public function find(ResourceType $type, string $resourceId, string $organizationId, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $timezone = OrganizationClock::timezone($organizationId);
        $query = Tour::query()->where('organization_id', $organizationId)
            ->whereNotIn('status', [TourStatus::CANCELLED->value, TourStatus::COMPLETED->value])
            // Préfiltre large sur la date (heures murales décalables d'un jour) ; la fenêtre exacte tranche ensuite.
            ->whereBetween('tour_date', [$from->utc()->subDays(2)->toDateString(), $to->utc()->addDays(2)->toDateString()])
            ->where(fn (Builder $q) => TourInvolvement::constrain($q, $type, [$resourceId]))
            ->orderBy('tour_date')->orderBy('tour_number');

        return $query->get()
            ->filter(function (Tour $tour) use ($from, $to, $timezone): bool {
                [$start, $end] = TourWindow::of($tour, $timezone);

                return $start < $to && $end > $from;
            })
            ->map(fn (Tour $tour): array => ['tourId' => $tour->id, 'tourNumber' => $tour->tour_number])
            ->values()->all();
    }
}
