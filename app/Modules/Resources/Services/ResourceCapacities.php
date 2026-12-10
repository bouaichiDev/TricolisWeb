<?php

declare(strict_types=1);

namespace App\Modules\Resources\Services;

use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Resources\Models\ResourceCapacity;
use App\Modules\Resources\Support\SystemUnits;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Model;

/**
 * Capacités d'une ressource à une date : code d'unité => valeur.
 *
 * Toutes les valeurs ont 4 décimales (`'12.0000'`), colonnes de la fiche
 * comprises, pour que l'appelant compare avec `bccomp` sans normaliser.
 * Une colonne nulle est omise ; une ligne valide à `$date` l'emporte sur la
 * colonne. `$date` est une date locale, lue au jour près.
 */
final class ResourceCapacities
{
    /** @return array<string, string> */
    public function of(Model $resource, CarbonInterface $date): array
    {
        $capacities = [];

        if ($resource instanceof Vehicle || $resource instanceof Trailer) {
            foreach (SystemUnits::COLUMNS as $code => $column) {
                $value = $resource->getAttributes()[$column] ?? null;

                if ($value !== null) {
                    $capacities[$code] = bcadd((string) $value, '0', 4);
                }
            }
        }

        $day = $date->toDateString();

        $rows = ResourceCapacity::query()
            ->with('unit:id,code')
            ->where('resource_type', $resource->getMorphClass())
            ->where('resource_id', $resource->getKey())
            ->where(fn ($q) => $q->whereNull('valid_from')->orWhere('valid_from', '<=', $day))
            ->where(fn ($q) => $q->whereNull('valid_to')->orWhere('valid_to', '>=', $day))
            ->get();

        foreach ($rows as $row) {
            $capacities[$row->unit->code] = bcadd((string) $row->value, '0', 4);
        }

        return $capacities;
    }
}
