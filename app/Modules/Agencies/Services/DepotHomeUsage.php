<?php

declare(strict_types=1);

namespace App\Modules\Agencies\Services;

use Illuminate\Support\Facades\DB;

/**
 * Nombre de ressources rattachées à un dépôt (départ ou retour ; dépôt d'un engin de manutention).
 *
 * Chaque ressource compte une fois, même si ses dépôts de départ et de retour
 * sont identiques. Toutes ces colonnes sont en RESTRICT sur `depots`.
 */
final readonly class DepotHomeUsage
{
    /** @var array<string, list<string>> table => colonnes qui désignent le dépôt */
    private const array COLUMNS = [
        'drivers' => ['start_depot_id', 'end_depot_id'],
        'vehicles' => ['start_depot_id', 'end_depot_id'],
        'trailers' => ['start_depot_id', 'end_depot_id'],
        'handling_equipment' => ['depot_id'],
    ];

    public function count(string $depotId): int
    {
        $total = 0;

        foreach (self::COLUMNS as $table => $columns) {
            $total += DB::table($table)
                ->where(function ($query) use ($columns, $depotId): void {
                    foreach ($columns as $column) {
                        $query->orWhere($column, $depotId);
                    }
                })
                ->count();
        }

        return $total;
    }
}
