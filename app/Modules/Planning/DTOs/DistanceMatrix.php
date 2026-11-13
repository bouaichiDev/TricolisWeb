<?php

declare(strict_types=1);

namespace App\Modules\Planning\DTOs;

/**
 * Durées (s) et distances (m) entre tous les points : `[origine][destination]`.
 * `null` : aucune route trouvée — jamais remplacée par une estimation.
 */
final readonly class DistanceMatrix
{
    /**
     * @param  list<list<int|null>>  $durations
     * @param  list<list<int|null>>  $distances
     */
    public function __construct(
        public array $durations,
        public array $distances,
        public int $ttlSeconds,
        public int $transactions = 0,
    ) {}

    public function size(): int
    {
        return count($this->durations);
    }

    public function duration(int $from, int $to): ?int
    {
        return $from === $to ? 0 : ($this->durations[$from][$to] ?? null);
    }

    public function distance(int $from, int $to): ?int
    {
        return $from === $to ? 0 : ($this->distances[$from][$to] ?? null);
    }
}
