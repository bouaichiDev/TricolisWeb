<?php

declare(strict_types=1);

namespace App\Modules\Planning\TomTom;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Sleep;
use LogicException;

/**
 * Appels HTTP vers TomTom : clé, débit, réessais, erreurs typées, compteur d'usage.
 *
 * Réessaie 429, 408, 5xx et les coupures réseau, avec backoff exponentiel et
 * gigue, en respectant `Retry-After` ; jamais 400, 401, 403 ni 596 ([CR], [SDKERR]).
 * Rien n'est journalisé avec la clé : seuls l'API, le chemin et le statut le sont.
 */
final readonly class TomTomClient
{
    private const array RETRYABLE = [408, 429, 500, 502, 503, 504];

    public function __construct(private TomTomThrottle $throttle) {}

    /** @param array<string, scalar> $query */
    public function get(TomTomAccount $account, string $api, string $path, array $query = []): TomTomResponse
    {
        return $this->send($account, $api, 'GET', $path, $query, null);
    }

    /**
     * @param  array<mixed>  $body
     * @param  array<string, scalar>  $query
     */
    public function post(TomTomAccount $account, string $api, string $path, array $body, array $query = []): TomTomResponse
    {
        return $this->send($account, $api, 'POST', $path, $query, $body);
    }

    /** Masque `key=` dans une URL avant tout journal. */
    public static function mask(string $url): string
    {
        return (string) preg_replace('/([?&]key=)[^&#]*/i', '$1***', $url);
    }

    /**
     * @param  array<string, scalar>  $query
     * @param  array<mixed>|null  $body
     */
    private function send(TomTomAccount $account, string $api, string $method, string $path, array $query, ?array $body): TomTomResponse
    {
        // Filet de sécurité : en test, un appel TomTom réel est impossible.
        if (app()->runningUnitTests() && ! Http::preventingStrayRequests()) {
            throw new LogicException('Appel TomTom en test sans Http::preventStrayRequests().');
        }

        if ($account->key === '') {
            throw TomTomFailure::invalidKey();
        }

        $retries = max(0, (int) config('services.tomtom.retries', 3));

        for ($attempt = 0; ; $attempt++) {
            $this->throttle->wait($api);

            try {
                $response = Http::timeout($account->timeoutSeconds)
                    ->connectTimeout((int) config('services.tomtom.connect_timeout_seconds', 5))
                    ->acceptJson()
                    ->withQueryParameters([...$query, 'key' => $account->key])
                    ->send($method, $account->url($path), $body === null ? [] : ['json' => $body]);
            } catch (ConnectionException) {
                TomTomUsage::record($account->organizationId, $api, 'failures');

                if ($attempt < $retries) {
                    $this->pause($attempt, null);

                    continue;
                }

                throw $this->logged($api, $path, TomTomFailure::unavailable('connexion ou délai dépassé'));
            }

            TomTomUsage::record($account->organizationId, $api);

            if ($response->successful()) {
                return TomTomResponse::from($response);
            }

            TomTomUsage::record($account->organizationId, $api, 'failures');

            if (in_array($response->status(), self::RETRYABLE, true) && $attempt < $retries) {
                $wait = $this->retryAfter($response);

                if ($wait === null || $wait <= (int) config('services.tomtom.max_retry_after_seconds', 30)) {
                    $this->pause($attempt, $wait);

                    continue;
                }
            }

            throw $this->logged($api, $path, $this->classify($response));
        }
    }

    private function classify(Response $response): TomTomFailure
    {
        $status = $response->status();
        $code = (string) (data_get($response->json(), 'detailedError.code') ?? data_get($response->json(), 'error.code') ?? '');

        return match (true) {
            $status === 401 => TomTomFailure::invalidKey(401),
            $status === 403 && preg_match('/quota|over\s*(rate|qps)|limit|exceeded/i', $response->body()) === 1 => TomTomFailure::quotaExceeded(403),
            $status === 403 => TomTomFailure::invalidKey(403),
            $status === 429 => TomTomFailure::quotaExceeded(429),
            in_array($code, ['NO_ROUTE_FOUND', 'MAP_MATCHING_FAILURE'], true) => TomTomFailure::noRoute($code),
            $status === 408 || $status >= 500 => TomTomFailure::unavailable('HTTP '.$status, $status),
            default => TomTomFailure::badRequest($status, $code !== '' ? $code : 'HTTP_'.$status),
        };
    }

    /** Secondes demandées par `Retry-After` (nombre ou date HTTP). */
    private function retryAfter(Response $response): ?int
    {
        $header = trim((string) $response->header('Retry-After'));

        if ($header === '') {
            return null;
        }

        if (ctype_digit($header)) {
            return (int) $header;
        }

        $at = strtotime($header);

        return $at === false ? null : max(0, $at - now()->timestamp);
    }

    private function pause(int $attempt, ?int $retryAfterSeconds): void
    {
        if ($retryAfterSeconds !== null) {
            Sleep::usleep($retryAfterSeconds * 1_000_000);

            return;
        }

        $base = max(1, (int) config('services.tomtom.backoff_ms', 500));
        $delay = min((int) config('services.tomtom.max_backoff_ms', 8000), $base * (2 ** $attempt));

        Sleep::usleep(($delay + random_int(0, intdiv($base, 2))) * 1000);
    }

    private function logged(string $api, string $path, TomTomFailure $failure): TomTomFailure
    {
        Log::warning('TomTom en échec', [
            'api' => $api,
            // Ni clé, ni coordonnées dans les journaux.
            'path' => preg_replace('#/[-\d.,:]+(?=/|$)#', '/…', self::mask($path)),
            'reason' => $failure->reason,
            'status' => $failure->status,
        ]);

        return $failure;
    }
}
