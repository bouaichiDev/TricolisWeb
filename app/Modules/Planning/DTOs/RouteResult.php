<?php

declare(strict_types=1);

namespace App\Modules\Planning\DTOs;

/**
 * Un itinéraire complet : un segment par paire de points consécutifs, et le tracé.
 *
 * `legs[i]` relie le point `i` au point `i + 1`. Un segment `null` est inconnu :
 * jamais remplacé par une estimation.
 */
final readonly class RouteResult
{
    /**
     * @param  list<RouteLeg|null>  $legs
     * @param  list<array{0: float, 1: float}>  $geometry  latitude, longitude
     */
    public function __construct(
        public array $legs,
        public array $geometry,
        public string $provider,
        /** Durée de conservation permise, en secondes (TTL borné par max-age). */
        public int $ttlSeconds,
    ) {}

    public static function empty(string $provider): self
    {
        return new self([], [], $provider, 0);
    }

    public function complete(): bool
    {
        return $this->legs !== [] && ! in_array(null, $this->legs, true);
    }
}
