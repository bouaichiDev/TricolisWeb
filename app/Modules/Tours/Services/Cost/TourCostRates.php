<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services\Cost;

use App\Modules\Resources\Models\ResourceCost;
use App\Modules\Tours\Models\Tour;
use Illuminate\Database\Eloquent\Builder;

/**
 * Taux en vigueur le jour de la tournée, pour toutes ses ressources, en une seule requête.
 * Les périodes d’un même élément ne se chevauchent pas : au plus un taux par ressource et type de coût.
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
}
