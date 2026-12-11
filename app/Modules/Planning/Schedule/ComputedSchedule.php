<?php

declare(strict_types=1);

namespace App\Modules\Planning\Schedule;

/**
 * Un horaire calculé, prêt à ranger : son empreinte d'entrées, son fournisseur,
 * sa durée de vie permise, l'horaire lui-même et le tracé.
 */
final readonly class ComputedSchedule
{
    /**
     * @param  array<string, mixed>  $schedule  {@see TourScheduleCalculator::calculate()}
     * @param  list<array{0: float, 1: float}>  $geometry
     */
    public function __construct(
        public string $inputsHash,
        public string $provider,
        public int $ttlSeconds,
        public array $schedule,
        public array $geometry,
    ) {}
}
