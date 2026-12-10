<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services\Cost;

use App\Shared\Database\MorphMap;
use App\Modules\Tours\Models\Tour;
use Illuminate\Support\Facades\DB;

/** Les ressources engagées dans une tournée, dans l’ordre des rôles : chauffeur, équipiers, véhicule, remorques, engins. */
final class TourCostResources
{
    /** @return list<array{type: string, id: string}> sans doublon (un équipier peut être aussi le chauffeur) */
    public static function of(Tour $tour): array
    {
        $rows = [];
        $rows[] = [MorphMap::DRIVER, $tour->driver_id];
        foreach (self::ids('tour_crew_members', 'driver_id', $tour->id, 'driver_id') as $id) {
            $rows[] = [MorphMap::DRIVER, $id];
        }
        $rows[] = [MorphMap::VEHICLE, $tour->vehicle_id];
        foreach (self::ids('tour_trailers', 'trailer_id', $tour->id, 'position') as $id) {
            $rows[] = [MorphMap::TRAILER, $id];
        }
        foreach (self::ids('tour_handling_equipment', 'handling_equipment_id', $tour->id, 'handling_equipment_id') as $id) {
            $rows[] = [MorphMap::HANDLING_EQUIPMENT, $id];
        }

        $seen = [];
        foreach ($rows as [$type, $id]) {
            if ($id !== null) {
                $seen["{$type}|{$id}"] = ['type' => $type, 'id' => (string) $id];
            }
        }

        return array_values($seen);
    }

    /** @return list<string> */
    private static function ids(string $table, string $column, string $tourId, string $orderBy): array
    {
        return DB::table($table)->where('tour_id', $tourId)->orderBy($orderBy)->pluck($column)->all();
    }
}
