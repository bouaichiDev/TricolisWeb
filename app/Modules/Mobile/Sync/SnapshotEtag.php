<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

/**
 * L'empreinte des instantanés d'un périmètre : ce que `changes` sert entier à
 * chaque passage faute d'horodatage (tournées, lignes, arrêts, retours, activités,
 * emplacements, colis à restituer, référentiels). Égale à celle que l'appareil a reçue,
 * ces listes ne repartent pas : il garde les siennes. Les deltas (réceptions,
 * colis, tombstones) partent toujours.
 *
 * Elle porte sur le **contenu** servi, droits et fenêtres de temps compris : ce
 * qui sort d'une fenêtre à minuit, ou un droit retiré, la change. Chaque liste est
 * triée avant le calcul : sans `ORDER BY` certaines lectures peuvent changer d'ordre,
 * et l'appareil relit de toute façon ses listes par identifiant. Aucune heure de
 * calcul n'y entre. Une heure de lecture dans une ligne (une anomalie d'activité
 * calculée) ne ferait que resservir la liste : jamais l'inverse, jamais de perte.
 * Les colis inconnus signalés (`receptionExceptions`) sont un instantané du dépôt.
 *
 * Le calcul lit les instantanés : il économise le réseau de l'appareil, pas la base.
 */
final class SnapshotEtag
{
    /** @var list<string> */
    // Toute liste que l'appareil tient pour un instantané (`mobile/src/offline/cache.ts`, `snapshot: true`) doit y être :
    // sur une empreinte inchangée, l'appareil les écarte toutes, et une liste absente d'ici ne lui arriverait jamais.
    private const array SNAPSHOTS = [
        'tours', 'tourPackages', 'tourStops', 'tourReturns', 'driverActivities', 'stockLocations', 'truckRestitutions', 'receptionExceptions',
        'pallets', 'depotDocks', 'depotPickups', 'depotTransfers', 'packageInventories', 'transferDepots',
    ];

    /**
     * @param  array<string, list<array<string, mixed>>>  $upserts
     * @param  array<string, mixed>  $referentials
     * @return array<string, mixed> les clés `etag`, `upserts`, et `referentials` ou `snapshotsUnchanged`
     */
    public static function apply(array $upserts, array $referentials, ?string $known): array
    {
        $etag = self::of($upserts, $referentials);

        return $etag === $known
            ? ['etag' => $etag, 'snapshotsUnchanged' => true, 'upserts' => (object) array_diff_key($upserts, array_flip(self::SNAPSHOTS))]
            : ['etag' => $etag, 'referentials' => $referentials, 'upserts' => (object) $upserts];
    }

    /**
     * @param  array<string, list<array<string, mixed>>>  $upserts
     * @param  array<string, mixed>  $referentials
     */
    public static function of(array $upserts, array $referentials): string
    {
        $parts = [];
        foreach (self::SNAPSHOTS as $key) {
            if (array_key_exists($key, $upserts)) {
                $parts[$key] = self::sorted($upserts[$key]);
            }
        }
        $parts['referentials'] = [
            ...$referentials,
            'statuses' => self::sorted((array) ($referentials['statuses'] ?? [])),
            'transitions' => self::sorted((array) ($referentials['transitions'] ?? [])),
        ];

        return hash('sha256', (string) json_encode($parts));
    }

    /**
     * @param  array<int, mixed>  $rows
     * @return list<string>
     */
    private static function sorted(array $rows): array
    {
        $encoded = array_map(static fn (mixed $row): string => (string) json_encode($row), $rows);
        sort($encoded, SORT_STRING);

        return $encoded;
    }
}
