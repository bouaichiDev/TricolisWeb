<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Addresses\Models\Address;
use App\Modules\Addresses\Models\EntityAddress;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Organizations\Support\OrganizationClock;
use App\Modules\Packages\Models\Package;
use App\Modules\Tours\Models\Tour;
use App\Shared\Database\MorphMap;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;

/**
 * Ce que la carte d'une tournée affiche, en plus de la tournée elle-même : distance, durées, poids, volume, point de départ.
 * Une valeur inconnue est `null`, jamais 0 : les colonnes `distance_meters` et `total_*` valent 0 tant que rien ne les a calculées.
 *
 * **Poids et volume** : la somme des colis distincts que la tournée porte, pas `tours.total_*`. Ces colonnes ont deux calculs
 * concurrents (`TourTotals`, tous les colis des commandes ; `RecalculateTourTotals`, les services, où un service de chargement recopie
 * sa commande), le dernier appelé gagne, et aucun ne connaît les imbrications. Ici :
 *
 * - un colis servi par deux services de la tournée compte une fois ;
 * - un colis contenu dans un autre colis de la tournée ne compte pas : la palette pèse déjà ses cartons ;
 * - on ne somme jamais les articles : répartis entre plusieurs colis, ou groupés dans un seul, ils compteraient deux fois ;
 * - un colis resté chez le chauffeur précédent (`custody = stranded`) n'est pas dans ce camion ;
 * - un colis sans poids rend le total incomplet, signalé : c'est alors un minimum.
 *
 * Sans aucun colis mesuré, `tours.total_*` reste la seule indication : il est servi s'il n'est pas nul.
 *
 * **Point de départ** : le dépôt de la tournée et son adresse principale (`DepotLocation`), sans repli sur l'agence ni sur le dépôt du
 * chauffeur. Sans dépôt, `null` : l'application dit « Départ non défini ». Ses coordonnées ne sont pas géocodées ici : pas d'appel externe à
 * chaque synchronisation ; absentes, l'application ne propose pas la navigation.
 *
 * **Durées** : les `planned_*` sont des heures du lieu, rendues telles quelles. Leur écart se calcule donc dans le fuseau de l'organisation,
 * où une nuit de changement d'heure compte bien une heure de plus ou de moins.
 */
final class TourCards
{
    /**
     * @param  Collection<int, Tour>  $tours
     * @param  list<array<string, mixed>>  $lines  les lignes servies au chauffeur pour ces tournées
     * @return array<string, array<string, mixed>> tournée => sa carte
     */
    public static function of(string $organizationId, Collection $tours, array $lines): array
    {
        $timezone = OrganizationClock::timezone($organizationId);
        $packages = self::packages($lines);
        $departures = self::departures($tours);
        $byTour = [];
        foreach ($lines as $line) {
            if (($line['custody'] ?? null) !== 'stranded' && isset($line['tourId'], $line['package']['id'])) {
                $byTour[$line['tourId']][$line['package']['id']] = true;
            }
        }

        return $tours->mapWithKeys(static fn (Tour $tour): array => [$tour->id => [
            'distanceMeters' => (int) $tour->distance_meters > 0 ? (int) $tour->distance_meters : null,
            'plannedMinutes' => self::plannedMinutes($tour->planned_start_at, $tour->planned_end_at, $timezone),
            'estimatedMinutes' => self::positive($tour->working_time_minutes) ?? self::positive($tour->driving_time_minutes),
            ...self::measures(array_keys($byTour[$tour->id] ?? []), $packages, $tour),
            'departure' => $tour->depot_id === null ? null : ($departures[$tour->depot_id] ?? null),
        ]])->all();
    }

    private static function plannedMinutes(?CarbonInterface $start, ?CarbonInterface $end, string $timezone): ?int
    {
        if ($start === null || $end === null) {
            return null;
        }
        $seconds = CarbonImmutable::parse($end->format('Y-m-d H:i:s'), $timezone)->getTimestamp() - CarbonImmutable::parse($start->format('Y-m-d H:i:s'), $timezone)->getTimestamp();

        return $seconds < 0 ? null : (int) round($seconds / 60);
    }

    private static function positive(mixed $minutes): ?int
    {
        return (int) $minutes > 0 ? (int) $minutes : null;
    }

    /**
     * Les colis des lignes et tous leurs ancêtres : un carton peut être sur la tournée dans une palette elle-même sur une autre.
     *
     * @param  list<array<string, mixed>>  $lines
     * @return array<string, Package>
     */
    private static function packages(array $lines): array
    {
        $found = [];
        $wanted = array_values(array_unique(array_filter(array_map(static fn (array $line): ?string => $line['package']['id'] ?? null, $lines))));
        while ($wanted !== []) {
            foreach (Package::whereIn('id', $wanted)->get(['id', 'parent_package_id', 'weight', 'volume']) as $package) {
                $found[$package->id] = $package;
            }
            $wanted = array_values(array_diff(array_unique(array_filter(array_map(static fn (Package $package): ?string => $package->parent_package_id, $found))), array_keys($found)));
        }

        return $found;
    }

    /**
     * @param  list<string>  $ids  les colis distincts de la tournée
     * @param  array<string, Package>  $packages
     * @return array{weightKg: ?float, weightComplete: bool, volumeM3: ?float, volumeComplete: bool}
     */
    private static function measures(array $ids, array $packages, Tour $tour): array
    {
        $outer = array_filter($ids, static fn (string $id): bool => ! self::insideAnother($id, $ids, $packages));
        [$weight, $weightComplete] = self::total($outer, $packages, 'weight', $tour->total_weight, 3);
        [$volume, $volumeComplete] = self::total($outer, $packages, 'volume', $tour->total_volume, 4);

        return ['weightKg' => $weight, 'weightComplete' => $weightComplete, 'volumeM3' => $volume, 'volumeComplete' => $volumeComplete];
    }

    /**
     * @param  list<string>  $ids
     * @param  array<string, Package>  $packages
     */
    private static function insideAnother(string $id, array $ids, array $packages): bool
    {
        $seen = [$id => true];
        for ($parent = $packages[$id]->parent_package_id ?? null; $parent !== null && ! isset($seen[$parent]); $parent = $packages[$parent]->parent_package_id ?? null) {
            if (in_array($parent, $ids, true)) {
                return true;
            }
            $seen[$parent] = true;
        }

        return false;
    }

    /**
     * @param  array<int, string>  $ids
     * @param  array<string, Package>  $packages
     * @return array{0: ?float, 1: bool}
     */
    private static function total(array $ids, array $packages, string $column, mixed $stored, int $decimals): array
    {
        $known = array_filter(array_map(static fn (string $id): float => (float) ($packages[$id]->{$column} ?? 0), $ids), static fn (float $value): bool => $value > 0);
        if ($known === []) {
            return [(float) $stored > 0 ? round((float) $stored, $decimals) : null, true];
        }

        return [round(array_sum($known), $decimals), count($known) === count($ids)];
    }

    /**
     * @param  Collection<int, Tour>  $tours
     * @return array<string, array<string, mixed>> dépôt => son lieu de départ
     */
    private static function departures(Collection $tours): array
    {
        $ids = $tours->pluck('depot_id')->filter()->unique()->values()->all();
        if ($ids === []) {
            return [];
        }
        // Comme `DepotLocation::addressOf` : la liaison principale, à défaut la plus ancienne ; ici pour tous les dépôts d'un coup.
        $links = EntityAddress::where('entity_type', MorphMap::DEPOT)->whereIn('entity_id', $ids)->orderByDesc('is_default')->orderBy('id')->get(['entity_id', 'address_id'])->unique('entity_id');
        $addresses = Address::whereIn('id', $links->pluck('address_id'))->get(['id', 'address_line_1', 'postal_code', 'city', 'latitude', 'longitude'])->keyBy('id');
        $linked = $links->mapWithKeys(static fn (EntityAddress $link): array => [$link->entity_id => $addresses->get($link->address_id)]);

        return Depot::whereIn('id', $ids)->get(['id', 'name'])->mapWithKeys(static function (Depot $depot) use ($linked): array {
            $address = $linked->get($depot->id);

            return [$depot->id => [
                'name' => $depot->name, 'line1' => $address?->address_line_1, 'postalCode' => $address?->postal_code, 'city' => $address?->city,
                'latitude' => $address?->latitude === null ? null : (float) $address->latitude, 'longitude' => $address?->longitude === null ? null : (float) $address->longitude,
            ]];
        })->all();
    }
}
