<?php

declare(strict_types=1);

namespace App\Modules\Planning\TomTom;

use App\Modules\Integrations\Models\OrganizationApiConfiguration;
use Illuminate\Support\Facades\Http;

/**
 * Choisit TomTom, ou non, pour un usage d'une organisation.
 *
 * Une ligne `organization_api_configurations` (code `gps_routing`,
 * `gps_route_geometry` ou `gps_geocoding`) déclare TomTom par son réglage JSON,
 * sans colonne nouvelle :
 *
 * ```json
 * { "provider": "tomtom", "travelMode": "truck" }
 * ```
 *
 * - ligne active qui déclare TomTom : TomTom, avec la clé chiffrée de la ligne,
 *   sinon celle du serveur ;
 * - ligne active d'un autre fournisseur : `null`, le fournisseur historique répond ;
 * - ligne inactive : `null` — l'organisation a coupé ce service, on ne le rouvre pas ;
 * - aucune ligne : TomTom si le serveur a une clé (`services.tomtom.key`), sinon `null`.
 */
final readonly class TomTomAccounts
{
    public const string PROVIDER = 'tomtom';

    public function for(string $organizationId, string $code): ?TomTomAccount
    {
        // En environnement de test sans `Http::fake` (parcours Playwright sur `artisan serve`), TomTom n'est jamais choisi :
        // le fournisseur historique répond, aucun appel réel n'est payé et rien ne casse.
        if (app()->runningUnitTests() && ! Http::preventingStrayRequests()) {
            return null;
        }

        $row = OrganizationApiConfiguration::where('organization_id', $organizationId)->where('code', $code)->first();

        if ($row !== null) {
            if (! $row->is_active || ! self::declaresTomTom($row)) {
                return null;
            }

            $settings = $row->settings ?? [];

            return new TomTomAccount(
                $organizationId,
                (string) ($row->hasCredentials() ? $row->credentials() : $this->serverKey()),
                str_starts_with((string) $row->base_url, 'https://') ? (string) $row->base_url : $this->baseUrl(),
                max(1, (int) $row->timeout_seconds),
                is_string($settings['travelMode'] ?? null) ? $settings['travelMode'] : $this->travelMode(),
                'organization',
            );
        }

        $key = $this->serverKey();

        return $key === '' ? null : new TomTomAccount(
            $organizationId,
            $key,
            $this->baseUrl(),
            max(1, (int) config('services.tomtom.timeout_seconds', 20)),
            $this->travelMode(),
            'server',
        );
    }

    public static function declaresTomTom(OrganizationApiConfiguration $row): bool
    {
        return mb_strtolower((string) data_get($row->settings ?? [], 'provider')) === self::PROVIDER;
    }

    private function serverKey(): string
    {
        $key = config('services.tomtom.key');

        return is_string($key) ? trim($key) : '';
    }

    private function baseUrl(): string
    {
        return (string) config('services.tomtom.base_url', 'https://api.tomtom.com');
    }

    private function travelMode(): string
    {
        return (string) config('services.tomtom.travel_mode', 'truck');
    }
}
