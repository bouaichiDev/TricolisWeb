<?php

declare(strict_types=1);

namespace App\Modules\Planning\TomTom;

use App\Modules\Fleet\DTOs\CombinationSpec;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Fleet\Services\RollingCombination;

/**
 * Dimensions et poids de l'ensemble roulant pour TomTom, **quand ils sont connus**.
 *
 * `payload_capacity` est une charge utile, pas le `vehicleWeight` attendu ([CR]) :
 * seul le poids total est envoyé. Aucune valeur n'est devinée ni nulle ou négative.
 */
final class VehicleParameters
{
    /** @return array<string, string> */
    public static function for(?Vehicle $vehicle): array
    {
        return self::forCombination($vehicle === null ? null : RollingCombination::of($vehicle, []));
    }

    /** @return array<string, string> */
    public static function forCombination(?CombinationSpec $spec): array
    {
        if ($spec === null) {
            return [];
        }

        $parameters = [
            'vehicleWeight' => $spec->grossWeightKg === null ? null : (string) $spec->grossWeightKg,
            'vehicleAxleWeight' => $spec->axleWeightKg === null ? null : (string) $spec->axleWeightKg,
            'vehicleLength' => $spec->lengthM,
            'vehicleWidth' => $spec->widthM,
            'vehicleHeight' => $spec->heightM,
        ];

        return array_filter($parameters, static fn (?string $value): bool => $value !== null && (float) $value > 0);
    }
}
