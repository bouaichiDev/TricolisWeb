<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services;

use App\Modules\Resources\Models\ResourceCapacity;
use App\Modules\Resources\Services\ResourceCapacities;
use App\Modules\Tours\Models\Tour;
use Illuminate\Database\Eloquent\Collection;

/**
 * Capacité réelle d'une tournée : code d'unité => valeur à 4 décimales.
 *
 * On part de la somme des capacités du véhicule et des remorques à la date de
 * la tournée, puis on retire ce que les engins embarqués occupent (poids,
 * volume, plancher). Un engin n'apporte aucune capacité. Jamais négatif ;
 * calcul en bcmath, sans flottant. Une tournée partie se calcule sur les
 * capacités et caractéristiques figées au départ ({@see DepartedResources}).
 *
 * Seule définition de la capacité d'une tournée (Ruling 17) : détail, liste,
 * alerte de surcharge de l'horaire et affectation du portail fournisseur.
 * Les paramètres physiques envoyés au calcul d'itinéraire restent bruts.
 */
final readonly class TourCapacity
{
    /** Ce qu'un engin occupe : unité => colonne de l'engin. */
    private const array OCCUPIED = [
        'kg' => 'weight_kg',
        'm3' => 'occupied_volume_m3',
        'floor_m' => 'occupied_floor_m',
    ];

    private const array RELATIONS = ['vehicle', 'trailers', 'handlingEquipment', 'resourceSnapshots'];

    public function __construct(private ResourceCapacities $capacities) {}

    /**
     * @param  array<string, list<ResourceCapacity>>|null  $rows  lignes préchargées (`ResourceCapacities::rowsOf`) ; null : lues ici
     * @return array<string, string>
     */
    public function of(Tour $tour, ?array $rows = null): array
    {
        $tour->loadMissing(self::RELATIONS);
        $date = $tour->tour_date;
        $snapshots = DepartedResources::of($tour);
        $equipment = $tour->handlingEquipment->map(static fn ($e) => DepartedResources::overlay($e, $snapshots));
        $total = [];

        foreach (array_filter([$tour->vehicle, ...$tour->trailers->all()]) as $element) {
            $values = DepartedResources::capacities($element, $snapshots) ?? ($rows === null
                ? $this->capacities->of($element, $date)
                : $this->capacities->fromRows($element, $date, $rows[$element->getMorphClass().'|'.$element->getKey()] ?? []));

            foreach ($values as $unit => $value) {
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

    /**
     * Une page de tournées : relations chargées d'un coup, lignes de capacité lues en une requête.
     *
     * @param  iterable<Tour>  $tours
     * @return array<string, array<string, string>> identifiant de tournée => capacités
     */
    public function many(iterable $tours): array
    {
        $tours = Collection::make($tours);

        if ($tours->isEmpty()) {
            return [];
        }

        $tours->loadMissing(self::RELATIONS);
        $resources = $tours->flatMap(static fn (Tour $tour): array => array_filter([$tour->vehicle, ...$tour->trailers->all()]));
        $rows = $this->capacities->rowsOf($resources, $tours->pluck('organization_id')->unique()->values()->all());

        return $tours->mapWithKeys(fn (Tour $tour): array => [$tour->id => $this->of($tour, $rows)])->all();
    }
}
