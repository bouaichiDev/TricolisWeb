<?php

declare(strict_types=1);

namespace App\Modules\Fleet\Services;

use App\Modules\Fleet\DTOs\CombinationSpec;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;

/**
 * Capacités et dimensions d'un véhicule et de ses remorques, réunies.
 *
 * Pur : aucune requête, l'appelant charge les remorques.
 * Capacités, plancher, longueur et poids total s'additionnent ; largeur,
 * hauteur et essieu retiennent le maximum (le maximum ignore l'inconnu, la
 * somme ne le supporte pas).
 */
final class RollingCombination
{
    /** @param  iterable<Trailer>  $trailers */
    public static function of(Vehicle $vehicle, iterable $trailers): CombinationSpec
    {
        $elements = [$vehicle, ...$trailers];

        return new CombinationSpec(
            payloadKg: self::sum($elements, 'payload_capacity', 3) ?? '0.000',
            volumeM3: self::sum($elements, 'volume_capacity', 4) ?? '0.0000',
            pallets: (int) array_sum(array_map(static fn ($e): int => (int) $e->pallet_capacity, $elements)),
            floorLengthM: self::sum($elements, 'floor_length_m', 2),
            grossWeightKg: ($gross = self::sum($elements, 'gross_weight_kg', 0)) === null ? null : (int) $gross,
            axleWeightKg: ($axle = self::max($elements, 'axle_weight_kg', 0)) === null ? null : (int) $axle,
            lengthM: self::sum($elements, 'length_m', 2),
            widthM: self::max($elements, 'width_m', 2),
            heightM: self::max($elements, 'height_m', 2),
        );
    }

    /** @param  list<Vehicle|Trailer>  $elements */
    private static function sum(array $elements, string $column, int $scale): ?string
    {
        $total = '0';

        foreach ($elements as $element) {
            $value = $element->getAttributes()[$column] ?? null;

            if ($value === null) {
                return null;
            }

            $total = bcadd($total, (string) $value, $scale);
        }

        return $total;
    }

    /** @param  list<Vehicle|Trailer>  $elements */
    private static function max(array $elements, string $column, int $scale): ?string
    {
        $max = null;

        foreach ($elements as $element) {
            $value = $element->getAttributes()[$column] ?? null;

            if ($value === null) {
                continue;
            }

            $value = bcadd((string) $value, '0', $scale);
            $max = $max === null || bccomp($value, $max, $scale) > 0 ? $value : $max;
        }

        return $max;
    }
}
