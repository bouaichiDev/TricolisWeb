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
 *
 * Pour une liste : `rowsOf` lit les lignes de toutes les ressources en une
 * requête, `fromRows` les filtre sur la date, sans autre requête.
 */
final class ResourceCapacities
{
    /** @return array<string, string> */
    public function of(Model $resource, CarbonInterface $date): array
    {
        $day = $date->toDateString();

        $rows = ResourceCapacity::query()
            ->with('unit:id,code')
            ->where('resource_type', $resource->getMorphClass())
            ->where('resource_id', $resource->getKey())
            ->where(fn ($q) => $q->whereNull('valid_from')->orWhere('valid_from', '<=', $day))
            ->where(fn ($q) => $q->whereNull('valid_to')->orWhere('valid_to', '>=', $day))
            ->get();

        return $this->combine($resource, $rows);
    }

    /**
     * Lignes de capacité de plusieurs ressources, toutes dates confondues, en une requête.
     *
     * @param  iterable<Model>  $resources
     * @param  list<string>  $organizationIds
     * @return array<string, list<ResourceCapacity>> clé « type|id »
     */
    public function rowsOf(iterable $resources, array $organizationIds): array
    {
        $ids = [];

        foreach ($resources as $resource) {
            $ids[$resource->getMorphClass()][$resource->getKey()] = true;
        }

        if ($ids === [] || $organizationIds === []) {
            return [];
        }

        return ResourceCapacity::query()
            ->with('unit:id,code')
            ->whereIn('organization_id', $organizationIds)
            ->where(function ($query) use ($ids): void {
                foreach ($ids as $type => $keys) {
                    $query->orWhere(fn ($q) => $q->where('resource_type', $type)->whereIn('resource_id', array_keys($keys)));
                }
            })
            ->get()
            ->groupBy(static fn (ResourceCapacity $row): string => $row->resource_type.'|'.$row->resource_id)
            ->map(static fn ($rows): array => $rows->values()->all())
            ->all();
    }

    /**
     * Comme `of`, sur des lignes déjà lues (`rowsOf`), filtrées ici sur la date.
     *
     * @param  iterable<ResourceCapacity>  $rows
     * @return array<string, string>
     */
    public function fromRows(Model $resource, CarbonInterface $date, iterable $rows): array
    {
        $day = $date->toDateString();
        $valid = [];

        foreach ($rows as $row) {
            if (($row->valid_from === null || $row->valid_from->toDateString() <= $day)
                && ($row->valid_to === null || $row->valid_to->toDateString() >= $day)) {
                $valid[] = $row;
            }
        }

        return $this->combine($resource, $valid);
    }

    /**
     * @param  iterable<ResourceCapacity>  $rows  lignes valides à la date
     * @return array<string, string>
     */
    private function combine(Model $resource, iterable $rows): array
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

        foreach ($rows as $row) {
            $capacities[$row->unit->code] = bcadd((string) $row->value, '0', 4);
        }

        return $capacities;
    }
}
