<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Config;
use Throwable;

/**
 * Le journal est la garantie d'idempotence, et il a une durée : une opération **inconnue** plus ancienne que ce journal a
 * pu être appliquée puis oubliée. Elle est refusée (`too_old`) plutôt que réappliquée.
 *
 * L'heure est celle de l'appareil, corrigée de l'écart connu (`clockOffsetSeconds`) : une horloge remise à zéro ne perd
 * pas une preuve d'aujourd'hui. Sans cet écart (ancien client, sans `sentAtDevice`), l'heure ne prouve rien, ni sans heure ou
 * illisible : le reste de la chaîne décide comme avant. Un refus définitif ne repose jamais sur une horloge qu'on ne sait pas juger.
 */
final class OperationAge
{
    public const string TOO_OLD = 'too_old';

    /**
     * @param  array<string, mixed>  $operation
     */
    public static function tooOld(array $operation): bool
    {
        try {
            $at = is_string($operation['occurredAtDevice'] ?? null) ? Carbon::parse($operation['occurredAtDevice'])->utc() : null;
        } catch (Throwable) {
            return false;
        }
        if ($at === null) {
            return false;
        }
        $offset = $operation['clockOffsetSeconds'] ?? null;

        return is_int($offset) && $at->addSeconds($offset)->lt(now()->subDays(Config::integer('retention.mobile_operations.delete_after_days', 365)));
    }
}
