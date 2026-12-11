<?php

declare(strict_types=1);

namespace App\Modules\Fleet\DTOs;

/**
 * Capacités et dimensions d'un ensemble roulant (véhicule et remorques attelées).
 *
 * Une valeur `null` est une valeur inconnue : jamais une somme partielle.
 */
final readonly class CombinationSpec
{
    public function __construct(
        public string $payloadKg,
        public string $volumeM3,
        public int $pallets,
        public ?string $floorLengthM,
        public ?int $grossWeightKg,
        public ?int $axleWeightKg,
        public ?string $lengthM,
        public ?string $widthM,
        public ?string $heightM,
    ) {}
}
