<?php

declare(strict_types=1);

namespace App\Modules\Planning\Schedule;

use App\Modules\Planning\DTOs\RouteLeg;
use Carbon\CarbonImmutable;

/**
 * Le déroulé d'une tournée, segment après segment : horloge, compteurs, pauses.
 *
 * **Rien n'est inventé.** Un segment inconnu rend l'horloge inconnue jusqu'au bout
 * (heures `null`, `complete = false`) ; les durées connues restent additionnées.
 *
 * Pause ({@see config('mobile.breaks')}, 45 min après 4 h) : posée à l'arrêt ou au
 * dépôt avant le segment (conduite ou service) qui ferait dépasser le travail
 * continu. Une attente au moins aussi longue qu'une pause remet le compteur à zéro.
 */
final class ScheduleRun
{
    public ?CarbonImmutable $clock;

    public bool $timesKnown;

    public bool $durationsKnown = true;

    public int $work = 0;

    public int $distance = 0;

    public int $driving = 0;

    public int $service = 0;

    public int $waiting = 0;

    public int $breakSeconds = 0;

    public int $trafficDelay = 0;

    /** @var list<array<string, mixed>> */
    public array $breaks = [];

    /** Arrêt où se trouve le véhicule ; `null` au dépôt. */
    private ?string $place = null;

    public function __construct(private readonly ScheduleInput $input)
    {
        $this->clock = $input->departure;
        $this->timesKnown = $input->departure !== null;
    }

    /** @return array{known: bool, departureAt: ?string, distanceMeters: ?int, durationSeconds: ?int, trafficDelaySeconds: ?int} */
    public function drive(?RouteLeg $leg): array
    {
        if ($leg === null) {
            $this->durationsKnown = false;
            $this->timesKnown = false;
            $this->clock = null;

            return ['known' => false, 'departureAt' => null, 'distanceMeters' => null, 'durationSeconds' => null, 'trafficDelaySeconds' => null];
        }

        $this->restBefore($leg->travelSeconds, 'drive');
        $departureAt = $this->clock?->toIso8601String();
        $delay = $leg->trafficDelaySeconds ?? null;
        $this->distance += $leg->distanceMeters;
        $this->driving += $leg->travelSeconds;
        $this->trafficDelay += (int) $delay;
        $this->work += $leg->travelSeconds;
        $this->clock = $this->clock?->addSeconds($leg->travelSeconds);

        return ['known' => true, 'departureAt' => $departureAt, 'distanceMeters' => $leg->distanceMeters, 'durationSeconds' => $leg->travelSeconds, 'trafficDelaySeconds' => $delay];
    }

    /** @return array<string, mixed> */
    public function serve(ScheduleStop $stop): array
    {
        $arrival = $this->clock;
        [$from, $to] = $arrival === null ? [$stop->windowFrom, $stop->windowTo] : $stop->windowOn($arrival);
        $wait = $arrival !== null && $from !== null && $arrival->lessThan($from) ? (int) $arrival->diffInSeconds($from) : 0;
        $start = $arrival?->addSeconds($wait);

        $this->waiting += $wait;
        $this->clock = $start;

        if ($wait > 0 && $this->input->breakSeconds > 0 && $wait >= $this->input->breakSeconds) {
            $this->work = 0;
        }

        $this->place = $stop->stopId;
        $this->restBefore($stop->serviceSeconds, 'service');
        $serviceStart = $this->clock;
        $lateness = $serviceStart !== null && $to !== null && $serviceStart->greaterThan($to) ? (int) $to->diffInSeconds($serviceStart) : 0;
        $this->service += $stop->serviceSeconds;
        $this->work += $stop->serviceSeconds;
        $this->clock = $this->clock?->addSeconds($stop->serviceSeconds);

        return [
            'arrivalAt' => $arrival?->toIso8601String(),
            'waitingSeconds' => $arrival === null ? null : $wait,
            'serviceStartAt' => $serviceStart?->toIso8601String(),
            'serviceSeconds' => $stop->serviceSeconds,
            'departureAt' => $this->clock?->toIso8601String(),
            'window' => $from === null && $to === null ? null : ['from' => $from?->toIso8601String(), 'to' => $to?->toIso8601String()],
            'windowConflict' => $from !== null && $to !== null && $from->greaterThan($to),
            'late' => $lateness > 0,
            'latenessSeconds' => $lateness,
            'dayOffset' => $this->dayOffset($arrival),
        ];
    }

    public function dayOffset(?CarbonImmutable $at): ?int
    {
        if ($at === null || $this->input->departure === null) {
            return null;
        }

        return (int) $this->input->departure->startOfDay()->diffInDays($at->startOfDay());
    }

    public function totalSeconds(): int
    {
        return $this->driving + $this->service + $this->waiting + $this->breakSeconds;
    }

    private function restBefore(int $nextSeconds, string $before): void
    {
        $after = $this->input->breakAfterSeconds;
        $duration = $this->input->breakSeconds;

        if (! $this->durationsKnown || $after <= 0 || $duration <= 0 || $nextSeconds <= 0 || $this->work === 0 || $this->work + $nextSeconds <= $after) {
            return;
        }

        $this->breaks[] = [
            'atStopId' => $this->place,
            'startAt' => $this->clock?->toIso8601String(),
            'endAt' => $this->clock?->addSeconds($duration)->toIso8601String(),
            'seconds' => $duration,
            'before' => $before,
            'workBeforeSeconds' => $this->work,
            'workLimitSeconds' => $after,
        ];
        $this->breakSeconds += $duration;
        $this->clock = $this->clock?->addSeconds($duration);
        $this->work = 0;
    }
}
