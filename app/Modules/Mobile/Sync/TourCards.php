<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Addresses\Models\Address;
use App\Modules\Addresses\Models\EntityAddress;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Organizations\Support\OrganizationClock;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Services\TourLoad;
use App\Shared\Database\MorphMap;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;

/**
 * Ce que la carte d'une tournée affiche, en plus de la tournée elle-même : distance, durées, poids, volume, point de départ.
 * Une valeur inconnue est `null`, jamais 0 : les colonnes `distance_meters` et `total_*` valent 0 tant que rien ne les a calculées.
 *
 * **Poids, volume, colis, charge restante** : {@see TourLoad}, la règle unique, la même que `tours.total_*` et les ressources
 * (`docs/planning/charge-tournee.md`). `weightComplete` / `volumeComplete` faux : un colis sans mesure, le total est un minimum.
 * Seul écart : un colis resté chez le chauffeur précédent (`custody = stranded`) n'est pas dans ce camion, il ne compte pas.
 * Tournée réservée par un planificateur : les totaux figés, réputés complets (l'application n'a pas d'état « inconnu »).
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
        $departures = self::departures($tours);
        $stranded = [];
        foreach ($lines as $line) {
            if (($line['custody'] ?? null) === 'stranded' && isset($line['tourId'], $line['package']['id'])) {
                $stranded[$line['tourId']][] = $line['package']['id'];
            }
        }
        $load = app(TourLoad::class);
        $loads = $load->forTours($tours, $stranded);

        return $tours->mapWithKeys(static fn (Tour $tour): array => [$tour->id => [
            'distanceMeters' => (int) $tour->distance_meters > 0 ? (int) $tour->distance_meters : null,
            'plannedMinutes' => self::plannedMinutes($tour->planned_start_at, $tour->planned_end_at, $timezone),
            'estimatedMinutes' => self::positive($tour->working_time_minutes) ?? self::positive($tour->driving_time_minutes),
            ...self::measures($load->shown($tour, $loads[$tour->id])),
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
     * Les clés de la carte : `weightComplete` / `volumeComplete` restent des booléens (figé : réputé complet).
     *
     * @param  array<string, mixed>  $shown
     * @return array<string, mixed>
     */
    private static function measures(array $shown): array
    {
        return [
            'weightKg' => $shown['weightKg'], 'weightComplete' => $shown['weightComplete'] ?? true,
            'volumeM3' => $shown['volumeM3'], 'volumeComplete' => $shown['volumeComplete'] ?? true,
            'packageCount' => $shown['packageCount'], 'remaining' => $shown['remaining'],
        ];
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
