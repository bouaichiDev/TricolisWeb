<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services;

use App\Modules\Agencies\Models\Depot;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Fleet\Models\Vehicle;

/**
 * Dépôt d'une tournée créée sans dépôt : celui de rattachement du véhicule, à
 * défaut celui du chauffeur.
 *
 * Un dépôt d'une autre agence n'est **pas** repris, sans erreur : l'utilisateur
 * n'a rien saisi, il n'y a donc rien à lui reprocher.
 */
final readonly class HomeDepotResolver
{
    /** @param  array<string, mixed>  $attributes  colonnes SQL de la tournée */
    public function for(array $attributes, string $organizationId): ?string
    {
        $agencyId = $attributes['agency_id'] ?? null;

        if (($attributes['depot_id'] ?? null) !== null || $agencyId === null) {
            return $attributes['depot_id'] ?? null;
        }

        $candidates = [
            ($attributes['vehicle_id'] ?? null) === null ? null
                : Vehicle::where('organization_id', $organizationId)->whereKey($attributes['vehicle_id'])->value('start_depot_id'),
            ($attributes['driver_id'] ?? null) === null ? null
                : Driver::where('organization_id', $organizationId)->whereKey($attributes['driver_id'])->value('start_depot_id'),
        ];

        foreach (array_filter($candidates) as $depotId) {
            if (Depot::where('agency_id', $agencyId)->whereKey($depotId)->exists()) {
                return $depotId;
            }
        }

        return null;
    }
}
