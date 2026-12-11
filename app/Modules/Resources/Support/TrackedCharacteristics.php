<?php

declare(strict_types=1);

namespace App\Modules\Resources\Support;

use App\Modules\Resources\Enums\ResourceType;
use BackedEnum;
use Illuminate\Database\Eloquent\Model;

/**
 * Colonnes dont le changement ouvre une nouvelle version, par type de ressource,
 * et leur lecture normalisée (celle que compare `CharacteristicVersions`).
 */
final class TrackedCharacteristics
{
    private const array SHARED = [
        'provider_id', 'payload_capacity', 'volume_capacity', 'pallet_capacity', 'floor_length_m',
        'gross_weight_kg', 'length_m', 'width_m', 'height_m', 'coupling_type', 'start_depot_id', 'end_depot_id',
    ];

    /** @return list<string> */
    public static function for(ResourceType $type): array
    {
        return match ($type) {
            ResourceType::Vehicle => ['vehicle_type_id', 'license_category', 'axle_weight_kg', ...self::SHARED],
            ResourceType::Trailer => ['trailer_type_id', ...self::SHARED],
            ResourceType::Driver => ['kind', 'provider_id', 'start_depot_id', 'end_depot_id'],
            ResourceType::HandlingEquipment => [],
        };
    }

    /**
     * Valeurs suivies de la ressource, telles que le modèle les expose (casts
     * appliqués), les énumérations ramenées à leur valeur.
     *
     * @return array<string, scalar|null>
     */
    public static function snapshot(Model $resource, ResourceType $type): array
    {
        $values = [];
        foreach (self::for($type) as $column) {
            $value = $resource->getAttribute($column);
            $values[$column] = $value instanceof BackedEnum ? $value->value : $value;
        }

        return $values;
    }

    /**
     * Forme comparable d’un jeu de valeurs : « 18.0000 », « 18 » et 18 sont la
     * même valeur, une chaîne non numérique reste telle quelle.
     *
     * @param  array<string, mixed>  $values
     * @return array<string, string|null>
     */
    public static function canonical(array $values): array
    {
        $canonical = [];
        foreach ($values as $column => $value) {
            $canonical[$column] = match (true) {
                $value === null => null,
                is_string($value) && is_numeric($value) && str_contains($value, '.') => rtrim(rtrim($value, '0'), '.'),
                default => (string) $value,
            };
        }
        ksort($canonical);

        return $canonical;
    }
}
