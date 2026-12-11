<?php

declare(strict_types=1);

namespace App\Modules\Resources\DTOs;

/**
 * Verdict de disponibilité d'une ressource sur un intervalle `[from, to)`.
 *
 * `holiday` est prévu dans le type mais jamais émis : le calendrier des jours fériés n'existe pas encore.
 * `from` et `to` sont en ISO 8601 avec décalage, dans le fuseau de l'organisation.
 *
 * @phpstan-type Conflict array{kind: 'outside_schedule'|'unavailable'|'busy'|'holiday', label: string, from: string, to: string}
 */
final readonly class AvailabilityResult
{
    /** @param  list<Conflict>  $conflicts */
    public function __construct(
        public bool $available,
        public array $conflicts = [],
    ) {}

    /** @param  list<Conflict>  $conflicts */
    public static function of(array $conflicts): self
    {
        return new self($conflicts === [], $conflicts);
    }
}
