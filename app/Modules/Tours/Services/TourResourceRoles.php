<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services;

use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourResourceSnapshot as Snapshot;
use App\Shared\Database\MorphMap;
use Illuminate\Support\Facades\DB;

/**
 * Les ressources engagées dans une tournée et leur rôle, dans l’ordre :
 * chauffeur, équipiers, véhicule, remorques (par position), engins.
 * Lectures simples, sans verrou : l’appelant tient déjà la tournée.
 */
final class TourResourceRoles
{
    /**
     * Sans doublon : un chauffeur principal aussi dans l’équipage reste `driver`.
     *
     * @return list<array{role: string, type: string, id: string}>
     */
    public static function of(Tour $tour): array
    {
        $rows = [[Snapshot::ROLE_DRIVER, MorphMap::DRIVER, $tour->driver_id]];
        foreach (self::ids('tour_crew_members', 'driver_id', $tour->id, 'driver_id') as $id) {
            $rows[] = [Snapshot::ROLE_CREW, MorphMap::DRIVER, $id];
        }
        $rows[] = [Snapshot::ROLE_VEHICLE, MorphMap::VEHICLE, $tour->vehicle_id];
        foreach (self::ids('tour_trailers', 'trailer_id', $tour->id, 'position') as $id) {
            $rows[] = [Snapshot::ROLE_TRAILER, MorphMap::TRAILER, $id];
        }
        foreach (self::ids('tour_handling_equipment', 'handling_equipment_id', $tour->id, 'handling_equipment_id') as $id) {
            $rows[] = [Snapshot::ROLE_HANDLING_EQUIPMENT, MorphMap::HANDLING_EQUIPMENT, $id];
        }

        $seen = [];
        foreach ($rows as [$role, $type, $id]) {
            if ($id !== null && ! isset($seen["{$type}|{$id}"])) {
                $seen["{$type}|{$id}"] = ['role' => $role, 'type' => $type, 'id' => (string) $id];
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
