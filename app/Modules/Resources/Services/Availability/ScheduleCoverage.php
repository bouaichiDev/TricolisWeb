<?php

declare(strict_types=1);

namespace App\Modules\Resources\Services\Availability;

use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\ResourceWorkSchedule;
use App\Modules\Resources\Support\ValidityPeriod;
use Carbon\CarbonImmutable;

/**
 * Couverture d'un intervalle par les plages horaires hebdomadaires (heures murales du fuseau de l'organisation).
 *
 * - Un jour est « contraint » si au moins une plage de la ressource y est valide (dates de validité, bornes
 *   incluses, jugées sur le jour calendaire local). Un jour sans plage valide ne contraint rien (décision n° 2) ;
 *   une ressource sans aucune plage valide sur l'intervalle est donc toujours disponible.
 * - Les instants des plages sont construits à l'heure murale (`parse("date HH:MM", fuseau)`), jamais en ajoutant
 *   des heures à minuit : un jour de changement d'heure garde ses 07:00-17:00. Une plage dont la fin ≤ début
 *   passe minuit ; celle de la veille compte donc dans la couverture.
 * - Chaque tranche non couverte, découpée par jour contraint et fusionnée si contiguë, donne un conflit.
 */
final class ScheduleCoverage
{
    /**
     * @param  list<string>  $ids
     * @return array<string, list<ResourceWorkSchedule>>
     */
    public function load(ResourceType $type, array $ids, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $first = $from->subDay()->toDateString();
        $last = $to->toDateString();

        return ResourceWorkSchedule::query()->where('resource_type', $type->value)->whereIn('resource_id', $ids)
            ->where(fn ($q) => $q->whereNull('valid_from')->orWhere('valid_from', '<=', $last))
            ->where(fn ($q) => $q->whereNull('valid_to')->orWhere('valid_to', '>=', $first))
            ->get()->groupBy('resource_id')->map(fn ($rows) => $rows->all())->all();
    }

    /**
     * @param  list<ResourceWorkSchedule>  $schedules
     * @return list<array{from: CarbonImmutable, to: CarbonImmutable}> tranches hors horaires, dans le fuseau de `$from`
     */
    public function uncovered(array $schedules, CarbonImmutable $from, CarbonImmutable $to): array
    {
        if ($schedules === []) {
            return [];
        }

        $timezone = $from->getTimezone()->getName();
        $from = $from->setTimezone($timezone);
        $days = $this->days($from->toDateString(), $to->setTimezone($timezone)->subMicrosecond()->toDateString());
        $constrained = array_values(array_filter($days, fn (string $day): bool => $this->validOn($schedules, $day)));
        if ($constrained === []) {
            return [];
        }

        $slots = $this->slots($schedules, [$this->shift($days[0], -1), ...$days], $timezone);
        $pieces = [];
        foreach ($this->gaps($slots, $from, $to) as $gap) {
            foreach ($constrained as $day) {
                $start = max($gap['from'], CarbonImmutable::parse("$day 00:00", $timezone));
                $end = min($gap['to'], CarbonImmutable::parse($this->shift($day, 1).' 00:00', $timezone));
                if ($start < $end) {
                    $pieces[] = ['from' => $start, 'to' => $end];
                }
            }
        }

        return $this->merge($pieces);
    }

    /**
     * Plages concrètes qui recoupent `[from, to)`, y compris celle de la veille au soir qui passe minuit.
     *
     * @param  list<ResourceWorkSchedule>  $schedules
     * @return list<array{from: CarbonImmutable, to: CarbonImmutable}> triées par début, dans le fuseau de `$from`
     */
    public function workSlots(array $schedules, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $timezone = $from->getTimezone()->getName();
        $days = $this->days($this->shift($from->toDateString(), -1), $to->setTimezone($timezone)->subMicrosecond()->toDateString());

        return array_values(array_filter($this->slots($schedules, $days, $timezone), fn (array $slot): bool => $slot['from'] < $to && $slot['to'] > $from));
    }

    /** @param  list<ResourceWorkSchedule>  $schedules */
    private function validOn(array $schedules, string $day): bool
    {
        $date = CarbonImmutable::parse($day, 'UTC');

        foreach ($schedules as $slot) {
            if (ValidityPeriod::fromNullable($slot->valid_from?->toDateString(), $slot->valid_to?->toDateString())->covers($date)) {
                return true;
            }
        }

        return false;
    }

    /**
     * @param  list<ResourceWorkSchedule>  $schedules
     * @param  list<string>  $days
     * @return list<array{from: CarbonImmutable, to: CarbonImmutable}> triées par début
     */
    private function slots(array $schedules, array $days, string $timezone): array
    {
        $slots = [];
        foreach ($days as $day) {
            $date = CarbonImmutable::parse($day, 'UTC');
            foreach ($schedules as $slot) {
                if ($slot->weekday !== $date->isoWeekday() || ! ValidityPeriod::fromNullable($slot->valid_from?->toDateString(), $slot->valid_to?->toDateString())->covers($date)) {
                    continue;
                }
                $start = CarbonImmutable::parse("$day {$slot->startsAtHm()}", $timezone);
                $endDay = $slot->endsAtHm() <= $slot->startsAtHm() ? $this->shift($day, 1) : $day;
                $slots[] = ['from' => $start, 'to' => CarbonImmutable::parse("$endDay {$slot->endsAtHm()}", $timezone)];
            }
        }
        usort($slots, fn (array $a, array $b): int => $a['from'] <=> $b['from']);

        return $slots;
    }

    /**
     * @param  list<array{from: CarbonImmutable, to: CarbonImmutable}>  $slots
     * @return list<array{from: CarbonImmutable, to: CarbonImmutable}>
     */
    private function gaps(array $slots, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $gaps = [];
        $cursor = $from;
        foreach ($slots as $slot) {
            if ($slot['from'] > $cursor) {
                $gaps[] = ['from' => $cursor, 'to' => min($slot['from'], $to)];
            }
            $cursor = max($cursor, $slot['to']);
            if ($cursor >= $to) {
                return $gaps;
            }
        }
        $gaps[] = ['from' => $cursor, 'to' => $to];

        return $gaps;
    }

    /**
     * @param  list<array{from: CarbonImmutable, to: CarbonImmutable}>  $pieces
     * @return list<array{from: CarbonImmutable, to: CarbonImmutable}>
     */
    private function merge(array $pieces): array
    {
        $merged = [];
        foreach ($pieces as $piece) {
            $last = array_key_last($merged);
            if ($last !== null && $merged[$last]['to'] == $piece['from']) {
                $merged[$last]['to'] = $piece['to'];
            } else {
                $merged[] = $piece;
            }
        }

        return $merged;
    }

    /** @return list<string> */
    private function days(string $first, string $last): array
    {
        $days = [];
        for ($day = $first; $day <= $last; $day = $this->shift($day, 1)) {
            $days[] = $day;
        }

        return $days;
    }

    private function shift(string $day, int $by): string
    {
        return CarbonImmutable::parse($day, 'UTC')->addDays($by)->toDateString();
    }
}
