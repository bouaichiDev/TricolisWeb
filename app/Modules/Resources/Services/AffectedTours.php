<?php

declare(strict_types=1);

namespace App\Modules\Resources\Services;

use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/** Tournées ni annulées ni terminées où la ressource est engagée et dont la fenêtre recoupe l'intervalle. */
final class AffectedTours
{
    /** @return list<array{tourId: string, tourNumber: string}> */
    public function find(ResourceType $type, string $resourceId, string $organizationId, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $query = Tour::query()->where('organization_id', $organizationId)
            ->whereNotIn('status', [TourStatus::CANCELLED->value, TourStatus::COMPLETED->value])
            // Préfiltre large sur la date (heures murales décalables d'un jour) ; la fenêtre exacte tranche ensuite.
            ->whereBetween('tour_date', [$from->utc()->subDays(2)->toDateString(), $to->utc()->addDays(2)->toDateString()])
            ->where(fn (Builder $q) => $this->involving($q, $type, $resourceId))
            ->orderBy('tour_date')->orderBy('tour_number');

        return $query->get()
            ->filter(function (Tour $tour) use ($from, $to): bool {
                [$start, $end] = TourWindow::of($tour);

                return $start < $to && $end > $from;
            })
            ->map(fn (Tour $tour): array => ['tourId' => $tour->id, 'tourNumber' => $tour->tour_number])
            ->values()->all();
    }

    /** @param  Builder<Tour>  $q */
    private function involving(Builder $q, ResourceType $type, string $id): void
    {
        $in = static fn (string $table, string $column) => DB::table($table)->select('tour_id')->where($column, $id);

        match ($type) {
            ResourceType::Driver => $q->where('driver_id', $id)->orWhereIn('id', $in('tour_crew_members', 'driver_id')),
            ResourceType::Vehicle => $q->where('vehicle_id', $id),
            ResourceType::Trailer => $q->whereIn('id', $in('tour_trailers', 'trailer_id')),
            ResourceType::HandlingEquipment => $q->whereIn('id', $in('tour_handling_equipment', 'handling_equipment_id')),
        };
    }
}
