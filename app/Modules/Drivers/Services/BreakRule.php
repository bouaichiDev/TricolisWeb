<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Services;

use App\Modules\Drivers\Models\DriverActivity;
use App\Modules\Drivers\Support\ActivityTypes;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;

/**
 * La règle de pause opérationnelle (`mobile.breaks` : 45 min après 4 h de
 * travail), évaluée service par service : la prise de service et ce qu'il
 * contient (`WorkSessions`), même après minuit. Un rappel, jamais un blocage ;
 * elle ne remplace pas les obligations légales.
 *
 * Le compteur « travaillé sans pause » repart à la fin de la dernière pause
 * close d'au moins `duration_minutes` ; il compte le temps de service depuis,
 * moins les pauses plus courtes prises entre-temps (l'attente reste du temps
 * de travail). La pause est due quand le compteur atteint `after_minutes` et
 * qu'aucune pause n'est en cours. Pour un service passé, `due` dit qu'il s'est
 * terminé au-delà du seuil.
 */
final class BreakRule
{
    /**
     * @param  Collection<int, DriverActivity>  $activities  le service et ce qu'il contient
     * @return array{afterMinutes: int, durationMinutes: int, workedWithoutBreakMinutes: int, due: bool}
     */
    public static function evaluate(Collection $activities): array
    {
        $after = (int) config('mobile.breaks.after_minutes');
        $duration = (int) config('mobile.breaks.duration_minutes');
        $work = $activities->where('activity_type', ActivityTypes::work());
        $breaks = $activities->where('activity_type', ActivityTypes::break());

        $reset = $breaks->filter(static fn (DriverActivity $break): bool => ! $break->isOpen() && self::seconds($break, null) >= $duration * 60)
            ->map(static fn (DriverActivity $break): CarbonInterface => $break->officialEndOrNow())->max();
        $worked = max(0, $work->sum(static fn (DriverActivity $activity): int => self::seconds($activity, $reset))
            - $breaks->sum(static fn (DriverActivity $activity): int => self::seconds($activity, $reset)));

        return [
            'afterMinutes' => $after, 'durationMinutes' => $duration, 'workedWithoutBreakMinutes' => (int) round($worked / 60),
            'due' => $work->isNotEmpty() && $breaks->every(static fn (DriverActivity $break): bool => ! $break->isOpen()) && $worked >= $after * 60,
        ];
    }

    /** Secondes officielles d'une activité (en cours : jusqu'à maintenant), à partir de `$from` s'il est donné. */
    public static function seconds(DriverActivity $activity, ?CarbonInterface $from): int
    {
        $start = $from !== null && $from->gt($activity->officialStart()) ? $from : $activity->officialStart();

        return max(0, (int) $start->diffInSeconds($activity->officialEndOrNow(), false));
    }
}
