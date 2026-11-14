<?php

declare(strict_types=1);

namespace App\Modules\Planning\TomTom;

use Illuminate\Http\Client\Response;

/**
 * Réponse réussie de TomTom : le corps JSON et la durée de cache permise.
 *
 * `maxAgeSeconds` vient de `Cache-Control: max-age` (CGU art. 11.4.2) ; `null`
 * quand l'en-tête est absent. L'art. 11.4.1 ne permet un cache que si l'en-tête est
 * présent : sans lui, rien n'est gardé (docs/planning/tomtom-conditions.md).
 */
final readonly class TomTomResponse
{
    /** @param array<mixed> $body */
    public function __construct(public array $body, public ?int $maxAgeSeconds, public int $status = 200) {}

    public static function from(Response $response): self
    {
        return new self(
            is_array($json = $response->json()) ? $json : [],
            self::maxAge($response->header('Cache-Control')),
            $response->status(),
        );
    }

    public static function maxAge(?string $cacheControl): ?int
    {
        if ($cacheControl === null || $cacheControl === '') {
            return null;
        }

        if (preg_match('/(?:^|,)\s*(no-store|no-cache)\s*(?:,|$)/i', $cacheControl) === 1) {
            return 0;
        }

        return preg_match('/max-age\s*=\s*(\d+)/i', $cacheControl, $match) === 1 ? (int) $match[1] : null;
    }

    /** Durée de vie d'un résultat : le TTL configuré, borné par `max-age` ; zéro sans en-tête de cache. */
    public function ttlSeconds(): int
    {
        $ttl = max(0, (int) config('services.tomtom.result_ttl_hours', 24)) * 3600;

        return $this->maxAgeSeconds === null ? 0 : min($ttl, $this->maxAgeSeconds);
    }
}
