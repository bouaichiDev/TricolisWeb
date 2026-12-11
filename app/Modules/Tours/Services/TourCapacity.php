<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services;

use App\Modules\Resources\Services\ResourceCapacities;
use App\Modules\Tours\Models\Tour;

/**
 * Capacité réelle d'une tournée : code d'unité => valeur à 4 décimales.
 *
 * On part de la somme des capacités du véhicule et des remorques à la date de
 * la tournée, puis on retire ce que les engins embarqués occupent (poids,
 * volume, plancher). Un engin n'apporte aucune capacité. Jamais négatif ;
 * calcul en bcmath, sans flottant. Une tournée partie se calcule sur les
 * capacités et caractéristiques figées au départ ({@see DepartedResources}).
 */
final readonly class TourCapacity
{
    /** Ce qu'un engin occupe : unité => colonne de l'engin. */
    private const array OCCUPIED = [
        'kg' => 'weight_kg',
        'm3' => 'occupied_volume_m3',
        'floor_m' => 'occupied_floor_m',
    ];

    public function __construct(private ResourceCapacities $capacities) {}

    /** @return array<string, string> */
    public function of(Tour $tour): array
    {
        $tour->loadMissing(['vehicle', 'trailers', 'handlingEquipment']);
        $date = $tour->tour_date;
        $snapshots = DepartedResources::of($tour);
        $equipment = $tour->handlingEquipment->map(static fn ($e) => DepartedResources::overlay($e, $snapshots));
        $total = [];

        foreach (array_filter([$tour->vehicle, ...$tour->trailers->all()]) as $element) {
            foreach (DepartedResources::capacities($element, $snapshots) ?? $this->capacities->of($element, $date) as $unit => $value) {
                $total[$unit] = bcadd($total[$unit] ?? '0', $value, 4);
            }
        }

        foreach (self::OCCUPIED as $unit => $column) {
            $occupied = '0';

            foreach ($equipment as $engine) {
                $occupied = bcadd($occupied, (string) $engine->{$column}, 4);
            }

            if (isset($total[$unit]) || bccomp($occupied, '0', 4) > 0) {
                $left = bcsub($total[$unit] ?? '0', $occupied, 4);
                $total[$unit] = bccomp($left, '0', 4) < 0 ? '0.0000' : $left;
            }
        }

        return $total;
    }
}
