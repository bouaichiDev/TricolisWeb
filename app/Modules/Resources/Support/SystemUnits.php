<?php

declare(strict_types=1);

namespace App\Modules\Resources\Support;

use App\Modules\Resources\Enums\UnitDimension;

/**
 * Les cinq unités système et leur lien avec les colonnes de `vehicles` et
 * `trailers` : seul endroit où cette correspondance est écrite.
 */
final class SystemUnits
{
    /** Code d'unité => colonne de capacité du véhicule et de la remorque. */
    public const array COLUMNS = [
        'kg' => 'payload_capacity',
        'm3' => 'volume_capacity',
        'pallet' => 'pallet_capacity',
        'floor_m' => 'floor_length_m',
    ];

    /** Code => [libellé, symbole, grandeur]. */
    public const array DEFINITIONS = [
        'kg' => ['Kilogramme', 'kg', UnitDimension::Weight],
        'm3' => ['Mètre cube', 'm³', UnitDimension::Volume],
        'pallet' => ['Palette', 'pal.', UnitDimension::Count],
        'floor_m' => ['Mètre de plancher', 'm', UnitDimension::Length],
        'hour' => ['Heure', 'h', UnitDimension::Time],
    ];

    /** Cette unité se règle-t-elle sur la fiche du véhicule ou de la remorque ? */
    public static function isColumnBacked(string $code): bool
    {
        return isset(self::COLUMNS[$code]);
    }
}
