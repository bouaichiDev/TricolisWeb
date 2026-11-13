<?php

declare(strict_types=1);

namespace App\Modules\Planning\Schedule;

/**
 * Un lieu du trajet : dépôt de départ, arrêt ou point d'arrivée.
 * Coordonnées `null` : lieu inconnu, ses segments le sont aussi.
 */
final readonly class SchedulePoint
{
    public function __construct(
        public ?string $name,
        public ?float $latitude,
        public ?float $longitude,
    ) {}

    public function known(): bool
    {
        return $this->latitude !== null && $this->longitude !== null;
    }

    /** @return array{0: float, 1: float} */
    public function pair(): array
    {
        return [(float) $this->latitude, (float) $this->longitude];
    }

    /** @return array{name: ?string, lat: ?float, lng: ?float} */
    public function toArray(): array
    {
        return ['name' => $this->name, 'lat' => $this->latitude, 'lng' => $this->longitude];
    }
}
