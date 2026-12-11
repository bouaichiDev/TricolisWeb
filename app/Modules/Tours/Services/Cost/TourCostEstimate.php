<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services\Cost;

use App\Modules\Organizations\Models\Organization;
use App\Modules\Resources\Enums\CostType;
use App\Modules\Tours\DTOs\TourCost;
use App\Modules\Tours\Enums\TourStopStatus;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStop;
use App\Modules\Tours\Services\DepartedResources;

/**
 * Coût estimé d’une tournée : pour chaque ressource engagée et chaque type de coût ayant un taux valide
 * le jour de la tournée, quantité × taux. Une quantité inconnue exclut la ligne du total et ajoute un avertissement.
 * Tournée partie : ressources et taux sont ceux de l’instantané du départ ; les quantités restent celles de la tournée.
 */
final readonly class TourCostEstimate
{
    public function for(Tour $tour): TourCost
    {
        $currency = (string) Organization::query()->whereKey($tour->organization_id)->value('currency_code');
        $departed = DepartedResources::of($tour);
        $resources = $departed === [] ? TourCostResources::of($tour)
            : array_values(array_map(static fn ($s): array => ['type' => $s->resource_type, 'id' => $s->resource_id], $departed));
        $rates = $departed === [] ? TourCostRates::load($tour, $resources) : TourCostRates::fromSnapshots($tour, $departed);
        $stops = TourStop::query()->where('tour_id', $tour->id)
            ->whereNotIn('status', [TourStopStatus::CANCELLED->value, TourStopStatus::SKIPPED->value])->count();
        $quantities = new TourCostQuantities($tour, $stops);

        $total = '0';
        $lines = [];
        $warnings = [];
        foreach ($resources as $resource) {
            foreach (CostType::cases() as $type) {
                $rate = $rates["{$resource['type']}|{$resource['id']}|{$type->value}"] ?? null;
                if ($rate === null) {
                    continue;
                }
                $quantity = $quantities->of($type);
                $amount = $quantity === null ? null : bcmul($quantity, $rate, CostMoney::SCALE);
                $amount === null ? $this->warn($warnings, TourCostQuantities::warningFor($type)) : $total = bcadd($total, $amount, CostMoney::SCALE);
                $lines[] = [
                    'resourceType' => $resource['type'], 'resourceId' => $resource['id'], 'costType' => $type->value,
                    'quantity' => $quantity === null ? null : CostMoney::render($quantity),
                    'rate' => CostMoney::render($rate),
                    'amount' => $amount === null ? null : CostMoney::render($amount),
                ];
            }
        }

        $revenue = TourRevenue::of($tour, $currency);
        if ($revenue['foreignExcluded']) {
            $this->warn($warnings, TourRevenue::FOREIGN_CURRENCY);
        }

        return new TourCost(
            total: CostMoney::render($total),
            currency: $currency,
            revenue: $revenue['revenue'] === null ? null : CostMoney::render($revenue['revenue']),
            margin: $revenue['revenue'] === null ? null : CostMoney::render(bcsub($revenue['revenue'], $total, CostMoney::SCALE)),
            lines: $lines,
            warnings: $warnings,
        );
    }

    /** @param  list<string>  $warnings */
    private function warn(array &$warnings, ?string $message): void
    {
        if ($message !== null && ! in_array($message, $warnings, true)) {
            $warnings[] = $message;
        }
    }
}
