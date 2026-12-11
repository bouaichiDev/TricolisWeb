<?php

declare(strict_types=1);

namespace App\Modules\Resources\Services;

use App\Modules\Organizations\Support\OrganizationClock;
use App\Modules\Planning\Schedule\TourScheduleInputs;
use App\Modules\Tours\Models\Tour;
use Carbon\CarbonImmutable;

/**
 * Fenêtre d'une tournée : heures murales du fuseau de l'organisation ; sans
 * heures prévues, toute la journée `tour_date` (00:00 à 24:00) ; une fin
 * inférieure ou égale au début passe minuit.
 */
final class TourWindow
{
    /**
     * `$timezone` évite de relire l'organisation quand l'appelant la connaît déjà (traitement par lot).
     *
     * @return array{0: CarbonImmutable, 1: CarbonImmutable}
     */
    public static function of(Tour $tour, ?string $timezone = null): array
    {
        $timezone ??= OrganizationClock::timezone($tour->organization_id);
        $start = TourScheduleInputs::wall($tour->planned_start_at, $timezone);
        $end = TourScheduleInputs::wall($tour->planned_end_at, $timezone);

        if ($start === null || $end === null) {
            $start = CarbonImmutable::parse($tour->tour_date->toDateString(), $timezone)->startOfDay();

            return [$start, $start->addDay()];
        }

        return [$start, $end <= $start ? $end->addDay() : $end];
    }
}
