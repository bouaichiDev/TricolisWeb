<?php

declare(strict_types=1);

namespace App\Modules\Planning\Services;

use App\Modules\Integrations\Models\OrganizationApiConfiguration;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use SimpleXMLElement;
use Throwable;

/**
 * Le géocodeur historique (« TRC GPS API ») : une adresse en une ligne, réponse XML.
 * Appelé par {@see GeocodingService}, {@see BatchGeocoder} et {@see AddressValidation}.
 *
 * `adress` (paramètre par défaut) s'écrit bien ainsi : c'est l'orthographe du service appelé.
 */
final readonly class TrcGpsGeocoder
{
    /** Nom du paramètre par défaut, celui du service actuel. */
    private const string DEFAULT_QUERY_KEY = 'adress';

    /**
     * L'URL appelée et le nom du paramètre qui porte l'adresse.
     *
     * @return array{0: string, 1: string}
     */
    public function endpoint(OrganizationApiConfiguration $configuration): array
    {
        $settings = $configuration->settings ?? [];
        $path = is_string($settings['path'] ?? null) ? $settings['path'] : '';
        $key = is_string($settings['queryKey'] ?? null) ? $settings['queryKey'] : self::DEFAULT_QUERY_KEY;

        return [rtrim($configuration->base_url, '/').'/'.ltrim($path, '/'), $key];
    }

    /**
     * @return array{0: float, 1: float}|null
     */
    public function ask(OrganizationApiConfiguration $configuration, string $query): ?array
    {
        [$url, $key] = $this->endpoint($configuration);

        try {
            $response = Http::timeout($configuration->timeout_seconds)->get($url, [$key => $query]);
        } catch (Throwable $exception) {
            Log::warning('Géocodage injoignable', ['message' => $exception->getMessage()]);

            return null;
        }

        if (! $response->successful()) {
            Log::warning('Géocodage en erreur', ['status' => $response->status()]);

            return null;
        }

        return $this->parse($response->body());
    }

    /**
     * Lit `<Result><Lat/><Lng/></Result>`.
     *
     * Le XML est analysé ici, jamais dans le navigateur : le §77 l'exige, et
     * cela évite d'exposer la forme du service à l'interface.
     *
     * @return array{0: float, 1: float}|null
     */
    public function parse(string $body): ?array
    {
        try {
            $xml = new SimpleXMLElement($body);
        } catch (Throwable) {
            Log::warning('Géocodage : réponse illisible');

            return null;
        }

        $latitude = (string) ($xml->Lat ?? '');
        $longitude = (string) ($xml->Lng ?? '');

        if (! is_numeric($latitude) || ! is_numeric($longitude)) {
            return null;
        }

        $latitude = (float) $latitude;
        $longitude = (float) $longitude;

        // Hors de ces bornes, ce n'est pas un point de la Terre. Le service
        // rend parfois 0,0 pour une adresse qu'il n'a pas trouvee : ce point
        // existe, au large du Ghana, et l'accepter afficherait un client
        // en plein ocean.
        if (abs($latitude) > 90.0 || abs($longitude) > 180.0) {
            return null;
        }

        if ($latitude === 0.0 && $longitude === 0.0) {
            return null;
        }

        return [$latitude, $longitude];
    }
}
