<?php

declare(strict_types=1);

namespace App\Modules\Resources\Data;

use Carbon\CarbonImmutable;

/** Déclaration d'une indisponibilité : instants (offset conservé), motif et commentaire. */
final readonly class UnavailabilityData
{
    public function __construct(
        public CarbonImmutable $startsAt,
        public CarbonImmutable $endsAt,
        public string $reasonId,
        public ?string $comment,
    ) {}

    /** @param  array<string, mixed>  $v */
    public static function fromValidated(array $v): self
    {
        return new self(CarbonImmutable::parse($v['startsAt']), CarbonImmutable::parse($v['endsAt']), $v['reasonId'], $v['comment'] ?? null);
    }
}
