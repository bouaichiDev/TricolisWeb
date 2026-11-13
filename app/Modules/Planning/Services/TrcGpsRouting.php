<?php

declare(strict_types=1);

namespace App\Modules\Planning\Services;

use App\Modules\Integrations\Models\OrganizationApiConfiguration;
use App\Modules\Planning\DTOs\RouteLeg;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use SimpleXMLElement;
use Throwable;

/**
 * Le fournisseur d'itinéraires historique (« TRC GPS API ») : un segment par appel, réponse XML.
 * Appelé par {@see RoutingService}, qui choisit le fournisseur et garde le cache par paire.
 */
final readonly class TrcGpsRouting
{
    /** Profil par défaut, celui du service actuel. */
    public const string DEFAULT_PROFILE = 'truckfast';

    public static function profile(OrganizationApiConfiguration $configuration): string
    {
        $settings = $configuration->settings ?? [];

        return is_string($settings['profile'] ?? null) ? $settings['profile'] : self::DEFAULT_PROFILE;
    }

    /**
     * @param  array{0: float, 1: float}  $from
     * @param  array{0: float, 1: float}  $to
     */
    public function between(OrganizationApiConfiguration $configuration, array $from, array $to): ?RouteLeg
    {
        $settings = $configuration->settings ?? [];
        $path = is_string($settings['path'] ?? null) ? $settings['path'] : '';

        try {
            $response = Http::timeout($configuration->timeout_seconds)
                ->get(rtrim($configuration->base_url, '/').'/'.ltrim($path, '/'), [
                    'profile' => self::profile($configuration),
                    'waypoints' => $this->waypoints($from, $to),
                ]);
        } catch (Throwable $exception) {
            Log::warning('Itinéraire injoignable', ['message' => $exception->getMessage()]);

            return null;
        }

        if (! $response->successful()) {
            Log::warning('Itinéraire en erreur', ['status' => $response->status()]);

            return null;
        }

        return $this->parse($response->body());
    }

    /**
     * `wy{lat}~{lng}*wy{lat}~{lng}` — la forme attendue par le service.
     *
     * @param  array{0: float, 1: float}  $from
     * @param  array{0: float, 1: float}  $to
     */
    public function waypoints(array $from, array $to): string
    {
        return sprintf('wy%s~%s*wy%s~%s', $from[0], $from[1], $to[0], $to[1]);
    }

    /**
     * Lit `<Result><Distance/><TravelTime/>…</Result>`.
     *
     * **Les unités sont mètres et secondes.** Vérifié sur la réponse de
     * référence Paris → Lyon : `Distance = 465536` et `TravelTime = 23611`,
     * soit 465 km en 6 h 33 — cohérent avec le trajet réel, et incompatible
     * avec toute autre lecture. Un test fige cette réponse.
     */
    public function parse(string $body): ?RouteLeg
    {
        try {
            $xml = new SimpleXMLElement($body);
        } catch (Throwable) {
            Log::warning('Itinéraire : réponse illisible');

            return null;
        }

        $distance = (string) ($xml->Distance ?? '');
        $travel = (string) ($xml->TravelTime ?? '');

        if (! is_numeric($distance) || ! is_numeric($travel)) {
            return null;
        }

        return new RouteLeg(
            distanceMeters: (int) $distance,
            travelSeconds: (int) $travel,
            trafficSeconds: is_numeric((string) ($xml->TrafficTime ?? '')) ? (int) $xml->TrafficTime : null,
            baseSeconds: is_numeric((string) ($xml->BaseTime ?? '')) ? (int) $xml->BaseTime : null,
        );
    }
}
