<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services\Cost;

use App\Modules\Resources\Models\ResourceCost;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourResourceSnapshot;
use App\Modules\Tours\Services\DepartedResources;
use Illuminate\Database\Eloquent\Builder;

/**
 * Taux en vigueur le jour de la tournée, pour toutes ses ressources, en une seule requête.
 * Les périodes d’un même élément ne se chevauchent pas : au plus un taux par ressource et type de coût.
 * Tournée partie (`of`) : une ressource figée au départ prend les taux de l’instantané, jamais les lignes
 * `resource_costs` actuelles ; une ressource ajoutée depuis prend les taux actuels.
 */
final class TourCostRates
{
    /**
     * @param  list<array{type: string, id: string}>  $resources
     * @return array<string, string> montant (échelle 4), clé « type|id|coût »
     */
    public static function load(Tour $tour, array $resources): array
    {
        if ($resources === []) {
            return [];
        }
        $day = $tour->tour_date->toDateString();
        $idsByType = [];
        foreach ($resources as $resource) {
            $idsByType[$resource['type']][] = $resource['id'];
        }

        $costs = ResourceCost::inOrganization($tour->organization_id)
            ->where(function (Builder $query) use ($idsByType): void {
                foreach ($idsByType as $type => $ids) {
                    $query->orWhere(fn (Builder $group) => $group->where('resource_type', $type)->whereIn('resource_id', $ids));
                }
            })
            ->where(fn (Builder $q) => $q->whereNull('valid_from')->orWhere('valid_from', '<=', $day))
            ->where(fn (Builder $q) => $q->whereNull('valid_to')->orWhere('valid_to', '>=', $day))
            ->get(['resource_type', 'resource_id', 'cost_type', 'amount']);

        $rates = [];
        foreach ($costs as $cost) {
            $rates["{$cost->resource_type}|{$cost->resource_id}|{$cost->cost_type}"] = (string) $cost->amount;
        }

        return $rates;
    }

    /**
     * Taux des ressources affectées : instantané pour celles figées au départ, `resource_costs` pour les autres.
     *
     * @param  list<array{type: string, id: string}>  $resources
     * @return array<string, string> montant, clé « type|id|coût »
     */
    public static function of(Tour $tour, array $resources): array
    {
        $departed = DepartedResources::of($tour);
        $frozen = array_intersect_key($departed, array_flip(array_map(static fn (array $r): string => "{$r['type']}|{$r['id']}", $resources)));
        $current = array_values(array_filter($resources, static fn (array $r): bool => ! isset($departed["{$r['type']}|{$r['id']}"])));

        return self::fromSnapshots($tour, $frozen) + self::load($tour, $current);
    }

    /**
     * Taux figés dans l’instantané du départ, toujours filtrés sur le jour de la tournée.
     *
     * @param  iterable<TourResourceSnapshot>  $snapshots
     * @return array<string, string> montant, clé « type|id|coût »
     */
    public static function fromSnapshots(Tour $tour, iterable $snapshots): array
    {
        $day = $tour->tour_date->toDateString();
        $rates = [];
        foreach ($snapshots as $snapshot) {
            foreach ((array) ($snapshot->snapshot['costs'] ?? []) as $cost) {
                $from = $cost['validFrom'] ?? null;
                $to = $cost['validTo'] ?? null;
                if (($from === null || $from <= $day) && ($to === null || $to >= $day)) {
                    $rates["{$snapshot->resource_type}|{$snapshot->resource_id}|{$cost['costType']}"] = (string) $cost['amount'];
                }
            }
        }

        return $rates;
    }
}
