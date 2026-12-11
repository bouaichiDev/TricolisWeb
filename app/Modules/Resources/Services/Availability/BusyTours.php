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
 * `[from, to)`. Une seule requête pour tout un lot : les ressources de la table de liaison (équipage, remorques,
 * engins) reviennent dans une colonne JSON `member_ids` de la même ligne.
 */
final class BusyTours
{
    /**
     * @param  list<string>  $ids
     * @return array<string, list<array{label: string, from: CarbonImmutable, to: CarbonImmutable, id: string, start: CarbonImmutable, end: CarbonImmutable}>> par ressource, bornes recoupées (`from`/`to`) et brutes (`start`/`end`)
     */
    public function load(ResourceType $type, array $ids, string $organizationId, CarbonImmutable $from, CarbonImmutable $to, ?string $ignoreTourId = null): array
    {
        $timezone = $from->getTimezone()->getName();
        $query = Tour::query()->select('tours.*')->where('organization_id', $organizationId)
            ->where('status', '!=', TourStatus::CANCELLED->value)
            ->when($ignoreTourId !== null, fn (Builder $q) => $q->where('id', '!=', $ignoreTourId))
            // Préfiltre large sur la date (heures murales décalables d'un jour) ; la fenêtre exacte tranche ensuite.
            ->whereBetween('tour_date', [$from->utc()->subDays(2)->toDateString(), $to->utc()->addDays(2)->toDateString()])
            ->where(fn (Builder $q) => TourInvolvement::constrain($q, $type, $ids))
            ->orderBy('tour_date')->orderBy('tour_number');

        $pivot = TourInvolvement::pivot($type);
        if ($pivot !== null) {
            $query->addSelect(['member_ids' => DB::table($pivot[0])->selectRaw("json_arrayagg({$pivot[1]})")
                ->whereColumn('tour_id', 'tours.id')->whereIn($pivot[1], $ids)]);
        }

        $found = [];
        foreach ($query->get() as $tour) {
            [$start, $end] = TourWindow::of($tour, $timezone);
            if ($start >= $to || $end <= $from) {
                continue;
            }

            $conflict = [
                'label' => $tour->tour_number, 'from' => $start > $from ? $start : $from, 'to' => $end < $to ? $end : $to,
                'id' => $tour->id, 'start' => $start, 'end' => $end,
            ];
            foreach ($this->resourcesOf($tour, $type, $ids) as $resourceId) {
                $found[$resourceId][] = $conflict;
            }
        }

        return $found;
    }

    /**
     * @param  list<string>  $ids
     * @return list<string>
     */
    private function resourcesOf(Tour $tour, ResourceType $type, array $ids): array
    {
        $direct = TourInvolvement::directColumn($type);
        $own = $direct !== null && in_array($tour->{$direct}, $ids, true) ? [$tour->{$direct}] : [];
        $members = json_decode((string) $tour->getAttribute('member_ids'), true) ?: [];

        return array_values(array_unique([...$own, ...$members]));
    }
}
