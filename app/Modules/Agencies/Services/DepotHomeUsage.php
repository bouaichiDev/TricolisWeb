<?php

declare(strict_types=1);

namespace App\Modules\Agencies\Services;

use Illuminate\Support\Facades\DB;

/**
 * Nombre de ressources rattachées à un dépôt (départ ou retour).
 *
 * Chaque ressource compte une fois, même si ses dépôts de départ et de retour
 * sont identiques.
 */
final readonly class DepotHomeUsage
{
    private const array TABLES = ['drivers', 'vehicles', 'trailers'];

    public function count(string $depotId): int
    {
        $total = 0;

        foreach (self::TABLES as $table) {
            $total += DB::table($table)
                ->where(fn ($query) => $query->where('start_depot_id', $depotId)->orWhere('end_depot_id', $depotId))
                ->count();
        }

        return $total;
    }
}
