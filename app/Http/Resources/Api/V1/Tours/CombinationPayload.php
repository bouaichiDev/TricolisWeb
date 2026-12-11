<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Tours;

use App\Modules\Fleet\DTOs\CombinationSpec;
use App\Modules\Fleet\Services\RollingCombination;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Services\DepartedResources;

/**
 * Capacités et dimensions de l'ensemble roulant d'une tournée, en JSON.
 *
 * Le véhicule et les remorques doivent être chargés. Une tournée partie se
 * calcule sur les caractéristiques figées au départ ({@see DepartedResources},
 * instantanés lus en une requête s'ils ne sont pas préchargés) : un changement
 * ultérieur de la fiche du véhicule ne la modifie pas.
 */
final class CombinationPayload
{
    public static function spec(Tour $tour): ?CombinationSpec
    {
        if ($tour->vehicle === null) {
            return null;
        }
        $snapshots = DepartedResources::of($tour);

        return RollingCombination::of(DepartedResources::overlay($tour->vehicle, $snapshots),
            $tour->trailers->map(static fn ($trailer) => DepartedResources::overlay($trailer, $snapshots)));
    }

    /** @return array{weight: string, volume: string, pallets: int}|null */
    public static function capacity(Tour $tour): ?array
    {
        $spec = self::spec($tour);

        return $spec === null ? null : ['weight' => $spec->payloadKg, 'volume' => $spec->volumeM3, 'pallets' => $spec->pallets];
    }

    /** @return array<string, mixed>|null */
    public static function detail(Tour $tour): ?array
    {
        $spec = self::spec($tour);

        return $spec === null ? null : [
            'trailers' => $tour->trailers->map(fn ($trailer): array => [
                'id' => $trailer->id,
                'code' => $trailer->code,
                'registrationNumber' => $trailer->registration_number,
                'position' => (int) $trailer->pivot->position,
            ])->values()->all(),
            'payloadKg' => $spec->payloadKg,
            'volumeM3' => $spec->volumeM3,
            'pallets' => $spec->pallets,
            'floorLengthM' => $spec->floorLengthM,
            'grossWeightKg' => $spec->grossWeightKg,
            'axleWeightKg' => $spec->axleWeightKg,
            'lengthM' => $spec->lengthM,
            'widthM' => $spec->widthM,
            'heightM' => $spec->heightM,
        ];
    }
}
