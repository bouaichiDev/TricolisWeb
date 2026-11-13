<?php

declare(strict_types=1);

namespace App\Modules\Planning\TomTom;

use Illuminate\Support\Facades\Cache;

/**
 * Compteur d'appels TomTom par organisation et par jour (cache, 3 jours).
 *
 * Pour l'observabilité seulement : la facturation fait foi chez TomTom. Les
 * matrices comptent aussi leurs transactions facturées (règle [MXB]).
 */
final class TomTomUsage
{
    public const array APIS = ['routing', 'matrix', 'geocoding'];

    private const int RETENTION_SECONDS = 3 * 86400;

    public static function record(string $organizationId, string $api, string $counter = 'requests', int $amount = 1): void
    {
        $key = self::key($organizationId, now()->toDateString(), $api, $counter);
        Cache::add($key, 0, self::RETENTION_SECONDS);
        Cache::increment($key, $amount);
    }

    /**
     * @return array<string, array{requests: int, failures: int, transactions: int}>
     */
    public static function of(string $organizationId, ?string $date = null): array
    {
        $date ??= now()->toDateString();
        $usage = [];

        foreach (self::APIS as $api) {
            foreach (['requests', 'failures', 'transactions'] as $counter) {
                $usage[$api][$counter] = (int) Cache::get(self::key($organizationId, $date, $api, $counter), 0);
            }
        }

        return $usage;
    }

    /** Transactions facturées d'une matrice : max(o, d) × 5 si les deux dépassent 5, sinon o × d. */
    public static function matrixTransactions(int $origins, int $destinations): int
    {
        return $origins > 5 && $destinations > 5
            ? max($origins, $destinations) * 5
            : $origins * $destinations;
    }

    private static function key(string $organizationId, string $date, string $api, string $counter): string
    {
        return sprintf('tomtom:usage:%s:%s:%s:%s', $organizationId, $date, $api, $counter);
    }
}
