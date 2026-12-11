<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services\Cost;

use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Services\TourResourceRoles;

/** Les ressources engagées dans une tournée, dans l’ordre des rôles : chauffeur, équipiers, véhicule, remorques, engins. */
final class TourCostResources
{
    /** @return list<array{type: string, id: string}> sans doublon (un équipier peut être aussi le chauffeur) */
    public static function of(Tour $tour): array
    {
        return array_map(static fn (array $r): array => ['type' => $r['type'], 'id' => $r['id']], TourResourceRoles::of($tour));
    }
}
