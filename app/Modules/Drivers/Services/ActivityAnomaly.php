<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Services;

use App\Modules\Drivers\Models\DriverActivity;
use App\Modules\Drivers\Support\ActivityTypes;

/**
 * L'anomalie d'une activité, calculée à la lecture : une alerte pour le
 * responsable et le chauffeur, jamais une écriture. Rien n'est fermé ni corrigé
 * automatiquement ; seul un responsable corrige, avec motif et audit.
 *
 * - `open_overnight` : encore ouverte, commencée un jour précédent au fuseau de
 *   l'organisation, et depuis au moins la durée d'une pause complète
 *   (`mobile.breaks.duration_minutes`) : une pause de cinq minutes à cheval sur
 *   minuit, en service de nuit, n'est pas un oubli. Vaut pour la pause et les
 *   autres types exclusifs (l'attente) : une attente oubliée la nuit compte comme
 *   du travail et empêche toute pause, c'est le même oubli.
 * - `long_break` : une pause (`ActivityTypes::break`) dont la durée, ou le temps
 *   écoulé si elle court encore, dépasse `mobile.driver.long_break_minutes`. Pas
 *   pour l'attente : une longue attente chez un client est un fait du terrain, déjà
 *   compté comme travail, pas le signe d'un oubli.
 *
 * Une activité close passée par le back-office (`source`) a été relue : plus
 * d'anomalie. Encore ouverte après correction, elle reste signalée : l'oubli demeure.
 * Le service n'est jamais signalé : un service de nuit est normal.
 */
final class ActivityAnomaly
{
    public const string LONG_BREAK = 'long_break';

    public const string OPEN_OVERNIGHT = 'open_overnight';

    public static function of(DriverActivity $activity): ?string
    {
        $reviewed = $activity->source === DriverActivity::SOURCE_BACKOFFICE && ! $activity->isOpen();
        if ($reviewed || ! in_array($activity->activity_type, self::watchedTypes(), true)) {
            return null;
        }
        if ($activity->isOpen() && self::startedBeforeToday($activity) && BreakRule::seconds($activity, null) >= (int) config('mobile.breaks.duration_minutes') * 60) {
            return self::OPEN_OVERNIGHT;
        }

        return $activity->activity_type === ActivityTypes::break() && BreakRule::seconds($activity, null) > self::longBreakMinutes() * 60
            ? self::LONG_BREAK : null;
    }

    /** @return list<string> les types qu'une anomalie peut viser : la pause et les exclusifs. */
    public static function watchedTypes(): array
    {
        return array_values(array_unique([ActivityTypes::break(), ...ActivityTypes::exclusive()]));
    }

    public static function longBreakMinutes(): int
    {
        return (int) config('mobile.driver.long_break_minutes');
    }

    private static function startedBeforeToday(DriverActivity $activity): bool
    {
        $timezone = $activity->organizationTimezone();

        return $activity->officialStart()->copy()->setTimezone($timezone)->toDateString() < now($timezone)->toDateString();
    }
}
