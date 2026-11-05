<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Drivers\Models\DriverActivity;
use App\Modules\Tours\Models\Tour;
use Illuminate\Support\Carbon;

/**
 * L'heure d'un geste du chauffeur, et sa place par rapport à la clôture.
 *
 * L'heure est celle de l'appareil, plausible, corrigée de l'écart connu de son
 * horloge (`sentAtDevice`) au-delà de la tolérance : une horloge qui retarde ne
 * fait pas passer un geste d'après la clôture pour un geste d'avant.
 *
 * Un geste qui précède la clôture (à `clock_skew_minutes` près : deux appareils
 * n'ont pas la même horloge) reste à enregistrer quand il arrive plus tard :
 * second appareil, opération renvoyée, médias encore en cours d'envoi. Sans heure
 * de l'appareil ou sans heure de fin de tournée, rien ne permet de dire qu'il la
 * précède : il reste refusé. Seule une tournée au statut de clôture y a droit :
 * annulée, elle n'a plus rien à recevoir. Une heure antérieure de plus de
 * `max_offline_days` à la réception n'est pas plausible (même règle que les activités) :
 * sans `sentAtDevice`, une horloge qui retarde reste la seule limite, voir la documentation.
 */
final class DriverEventTime
{
    /**
     * @param  array<string, mixed>  $operation
     */
    public static function of(array $operation): ?Carbon
    {
        $at = ApplyOperations::deviceTime($operation['occurredAtDevice'] ?? null);
        $offset = $operation['clockOffsetSeconds'] ?? null;

        return $at?->addSeconds((int) DriverActivity::significantOffset($offset === null ? null : (int) $offset));
    }

    /**
     * L'heure du geste si elle peut servir de preuve : ni absente, ni plus ancienne que
     * `mobile.driver.max_offline_days` à la réception.
     *
     * @param  array<string, mixed>  $operation
     */
    public static function plausible(array $operation): ?Carbon
    {
        $at = self::of($operation);

        return $at !== null && $at->gte(now()->subDays((int) config('mobile.driver.max_offline_days'))) ? $at : null;
    }

    /**
     * L'heure du geste si elle peut soutenir une exception à une retenue : plausible, et l'écart d'horloge connu (`sentAtDevice`).
     * Sans cet écart, un appareil dit l'heure qu'il veut : elle ne lève rien.
     *
     * @param  array<string, mixed>  $operation
     */
    public static function provable(array $operation): ?Carbon
    {
        return ($operation['clockOffsetSeconds'] ?? null) === null ? null : self::plausible($operation);
    }

    /** La tournée est au statut que pose la clôture (`mobile.driver.complete_status`). */
    public static function closed(Tour $tour): bool
    {
        return $tour->status->value === (string) config('mobile.driver.complete_status');
    }

    /**
     * @param  array<string, mixed>  $operation
     */
    public static function precedesClosure(Tour $tour, array $operation): bool
    {
        $at = self::plausible($operation);

        return self::closed($tour) && $at !== null && $tour->actual_end_at !== null
            && $at->lte($tour->actual_end_at->copy()->addMinutes((int) config('mobile.driver.clock_skew_minutes')));
    }
}
