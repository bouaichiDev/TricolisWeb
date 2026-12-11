<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Services;

use Illuminate\Cache\RateLimiter;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Config;

/**
 * Ce qu'un compte peut déposer sur le disque en 24 h, en fichiers et en volume (`mobile_security.media_daily`), compté à
 * part des débits par minute. Un dépassement répond 429 avec `Retry-After` : l'application garde le fichier et
 * réessaie plus tard, aucune preuve ne se perd. Le compteur vit en cache : le perdre rend de la marge, jamais un refus de plus.
 */
final readonly class MobileMediaQuota
{
    private const int WINDOW_SECONDS = 86400;

    public function __construct(private RateLimiter $limiter) {}

    public function assertAllows(string $userId, int $bytes): void
    {
        $files = $this->limiter->attempts(self::filesKey($userId));
        $kilobytes = $this->limiter->attempts(self::kilobytesKey($userId));

        if ($files >= Config::integer('mobile_security.media_daily.files', 1000)
            || $kilobytes + self::kilobytes($bytes) > Config::integer('mobile_security.media_daily.megabytes', 2048) * 1024) {
            $retryAfter = max($this->limiter->availableIn(self::filesKey($userId)), 60);

            throw new HttpResponseException(response()->json(
                ['message' => 'Le quota journalier de photos de ce compte est atteint : elles restent sur l’appareil et repartiront plus tard.', 'code' => 'media_quota_exceeded'],
                JsonResponse::HTTP_TOO_MANY_REQUESTS,
                ['Retry-After' => (string) $retryAfter],
            ));
        }
    }

    public function record(string $userId, int $bytes): void
    {
        $this->limiter->hit(self::filesKey($userId), self::WINDOW_SECONDS);
        $this->limiter->increment(self::kilobytesKey($userId), self::WINDOW_SECONDS, self::kilobytes($bytes));
    }

    private static function kilobytes(int $bytes): int
    {
        return (int) ceil($bytes / 1024);
    }

    private static function filesKey(string $userId): string
    {
        return 'mobile-media-daily-files|'.$userId;
    }

    private static function kilobytesKey(string $userId): string
    {
        return 'mobile-media-daily-kb|'.$userId;
    }
}
