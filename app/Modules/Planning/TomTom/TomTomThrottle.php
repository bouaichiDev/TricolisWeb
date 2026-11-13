<?php

declare(strict_types=1);

namespace App\Modules\Planning\TomTom;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Sleep;

/**
 * Limite de débit par API, partagée entre processus (cache) : une fenêtre d'une seconde.
 *
 * La limite TomTom vaut par clé, pas par organisation : le compteur est global.
 * Au-delà, on attend la seconde suivante, dix fois au plus ; ensuite on laisse
 * partir (TomTom répondra 429, et le client réessaiera avec backoff).
 */
final class TomTomThrottle
{
    private const int MAX_WAITS = 10;

    public function wait(string $api): void
    {
        $limit = (int) config('services.tomtom.qps.'.$api, 4);

        if ($limit <= 0) {
            return;
        }

        for ($waits = 0; $waits < self::MAX_WAITS; $waits++) {
            $now = now();
            $bucket = sprintf('tomtom:qps:%s:%d', $api, $now->timestamp);
            Cache::add($bucket, 0, 5);

            if ((int) Cache::increment($bucket) <= $limit) {
                return;
            }

            // Jusqu'au début de la seconde suivante.
            Sleep::usleep(max(1000, 1_000_000 - (int) $now->format('u')));
        }
    }
}
