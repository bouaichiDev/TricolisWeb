<?php

declare(strict_types=1);

namespace App\Modules\Planning\TomTom;

/**
 * Droits de conservation des Résultats TomTom, accordés explicitement par contrat.
 *
 * Les CGU du portail (art. 11.4) interdisent de conserver un Résultat, hors cache
 * client borné par `Cache-Control` : aucun droit n'est donc présumé. Chaque droit
 * s'ouvre par `TOMTOM_STORAGE_RIGHTS` (liste séparée par des virgules) une fois
 * un accord écrit obtenu (docs/planning/tomtom-conditions.md).
 *
 * Sans droit, seules les données Tricolis sont rangées : adresses saisies, ordre
 * des arrêts, heures réelles. Les distances, durées, tracés et coordonnées
 * calculés par TomTom ne servent qu'à la réponse en cours.
 */
final class TomTomStorageRights
{
    /** Coordonnées d'une adresse trouvées par le géocodage TomTom. */
    public const string GEOCODES = 'geocodes';

    /** Distances et durées d'un itinéraire, rangées sur la tournée (`tour_periods`, totaux). */
    public const string ROUTE_PLAN = 'route_plan';

    /** Distances, durées et gains d'une proposition d'optimisation. */
    public const string PROPOSAL_METRICS = 'proposal_metrics';

    public const array ALL = [self::GEOCODES, self::ROUTE_PLAN, self::PROPOSAL_METRICS];

    public static function allows(string $right): bool
    {
        return in_array($right, self::granted(), true);
    }

    /** @return list<string> */
    public static function granted(): array
    {
        $rights = config('services.tomtom.storage_rights', []);
        $rights = is_string($rights) ? explode(',', $rights) : (array) $rights;

        return array_values(array_intersect(self::ALL, array_map(static fn ($right): string => trim((string) $right), $rights)));
    }
}
