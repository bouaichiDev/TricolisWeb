<?php

declare(strict_types=1);

namespace App\Modules\Resources\Services\Availability;

use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Tours\Models\Tour;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Où une ressource est engagée dans une tournée : colonne directe de `tours` (chauffeur principal, véhicule)
 * et/ou table de liaison (équipage, remorques, engins). Partagé par `AffectedTours` et `BusyTours`.
 */
final class TourInvolvement
{
    /** Colonne de `tours` qui porte directement la ressource. */
    public static function directColumn(ResourceType $type): ?string
    {
        return match ($type) {
            ResourceType::Driver => 'driver_id',
            ResourceType::Vehicle => 'vehicle_id',
            default => null,
        };
    }

    /** @return array{0: string, 1: string}|null table de liaison et colonne de la ressource */
    public static function pivot(ResourceType $type): ?array
    {
        return match ($type) {
            ResourceType::Driver => ['tour_crew_members', 'driver_id'],
            ResourceType::Trailer => ['tour_trailers', 'trailer_id'],
            ResourceType::HandlingEquipment => ['tour_handling_equipment', 'handling_equipment_id'],
            ResourceType::Vehicle => null,
        };
    }

    /**
     * Restreint la requête aux tournées où l'une des ressources est engagée.
     *
     * @param  Builder<Tour>  $query
     * @param  list<string>  $ids
     */
    public static function constrain(Builder $query, ResourceType $type, array $ids): void
    {
        $direct = self::directColumn($type);
        $pivot = self::pivot($type);

        if ($direct !== null) {
            $query->whereIn($direct, $ids);
        }

        if ($pivot !== null) {
            $in = DB::table($pivot[0])->select('tour_id')->whereIn($pivot[1], $ids);
            $direct === null ? $query->whereIn('id', $in) : $query->orWhereIn('id', $in);
        }
    }
}
