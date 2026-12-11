<?php

declare(strict_types=1);

namespace App\Modules\Planning\Schedule;

use App\Modules\Planning\TomTom\VehicleParameters;
use Carbon\CarbonImmutable;

/**
 * Tout ce dont l'horaire d'une tournée dépend, et rien d'autre.
 *
 * `hash()` résume ces entrées : un estimé calculé sur un autre résumé est périmé.
 * Arrondis : coordonnées à 5 décimales (≈ 1 m), départ à la minute.
 */
final readonly class ScheduleInput
{
    /**
     * @param  list<ScheduleStop>  $stops  dans l'ordre de passage
     * @param  array{weightKg: ?string, volumeM3: ?string}  $capacity  capacité réelle, 4 décimales (bcmath)
     * @param  array{weightKg: ?float, volumeM3: ?float}  $load
     */
    public function __construct(
        public string $tourId,
        public string $organizationId,
        public string $timezone,
        public ?CarbonImmutable $departure,
        public ?CarbonImmutable $plannedEnd,
        public SchedulePoint $start,
        public SchedulePoint $end,
        public array $stops,
        public ?string $vehicleId,
        public array $capacity,
        public array $load,
        public int $breakAfterSeconds,
        public int $breakSeconds,
        /** Paramètres véhicule TomTom ({@see VehicleParameters}). */
        public array $vehicleParameters = [],
    ) {}

    /** Départ, arrêts, arrivée : les nœuds du trajet, dans l'ordre. @return list<SchedulePoint> */
    public function nodes(): array
    {
        return [$this->start, ...array_map(static fn (ScheduleStop $stop): SchedulePoint => $stop->point, $this->stops), $this->end];
    }

    public function hash(): string
    {
        $point = static fn (SchedulePoint $point): ?string => $point->known()
            ? sprintf('%.5F,%.5F', $point->latitude, $point->longitude)
            : null;

        return hash('sha256', (string) json_encode([
            'v' => 3,
            'tour' => $this->tourId,
            'departure' => $this->departure?->format('Y-m-d H:i'),
            'plannedEnd' => $this->plannedEnd?->format('Y-m-d H:i'),
            'start' => $point($this->start),
            'end' => $point($this->end),
            'vehicle' => $this->vehicleId,
            'vehicleParameters' => $this->vehicleParameters,
            // En nombres, comme avant le passage aux chaînes : les estimés déjà calculés restent valides.
            'capacity' => array_map(static fn (?string $value): ?float => $value === null ? null : (float) $value, $this->capacity),
            'load' => $this->load,
            'break' => [$this->breakAfterSeconds, $this->breakSeconds],
            'stops' => array_map(static fn (ScheduleStop $stop): array => [
                $stop->stopId,
                $stop->status,
                $stop->orderIds,
                $point($stop->point),
                $stop->serviceSeconds,
                $stop->windowFrom?->format('Y-m-d H:i'),
                $stop->windowTo?->format('Y-m-d H:i'),
                $stop->addressFrom,
                $stop->addressTo,
            ], $this->stops),
        ]));
    }
}
