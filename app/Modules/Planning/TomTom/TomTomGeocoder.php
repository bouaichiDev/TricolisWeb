<?php

declare(strict_types=1);

namespace App\Modules\Planning\TomTom;

use App\Modules\Addresses\Models\Address;
use App\Modules\Planning\DTOs\GeocodeMatch;
use Illuminate\Support\Facades\Cache;

/**
 * Géocodage structuré TomTom (`search/2/structuredGeocode`), avec score de correspondance.
 *
 * Les champs saisis partent séparés ([SGEO]) : `countryCode` obligatoire (pays de
 * l'adresse, sinon `services.tomtom.default_country`). Le meilleur résultat seul
 * est lu. Un 0,0 ou un point hors de la Terre est refusé, comme ailleurs.
 */
final readonly class TomTomGeocoder
{
    public function __construct(private TomTomClient $client) {}

    public function match(TomTomAccount $account, Address $address): ?GeocodeMatch
    {
        $query = array_filter([
            'countryCode' => mb_strtoupper((string) ($address->country ?: config('services.tomtom.default_country', 'MA'))),
            'streetNumber' => trim((string) $address->address_number),
            'streetName' => trim((string) ($address->route ?: $address->address_line_1)),
            'municipality' => trim((string) ($address->city ?: $address->town)),
            'postalCode' => trim((string) $address->postal_code),
        ], static fn (string $value): bool => $value !== '');

        if (! isset($query['streetName']) && ! isset($query['municipality']) && ! isset($query['postalCode'])) {
            return null;
        }

        $query['limit'] = '1';
        $key = 'tomtom:geocode:'.$account->organizationId.':'.hash('sha256', (string) json_encode($query));

        if (Cache::has($key)) {
            return Cache::get($key);
        }

        $response = $this->client->get($account, 'geocoding', 'search/2/structuredGeocode.json', $query);
        $match = $this->parse($response->body);

        if ($response->ttlSeconds() > 0) {
            Cache::put($key, $match, $response->ttlSeconds());
        }

        return $match;
    }

    /** @param array<mixed> $body */
    public function parse(array $body): ?GeocodeMatch
    {
        $result = data_get($body, 'results.0');

        if (! is_array($result) || ! is_numeric(data_get($result, 'position.lat')) || ! is_numeric(data_get($result, 'position.lon'))) {
            return null;
        }

        $latitude = (float) data_get($result, 'position.lat');
        $longitude = (float) data_get($result, 'position.lon');

        if (abs($latitude) > 90.0 || abs($longitude) > 180.0 || ($latitude === 0.0 && $longitude === 0.0)) {
            return null;
        }

        $entry = collect((array) ($result['entryPoints'] ?? []))->firstWhere('type', 'main');

        return new GeocodeMatch(
            $latitude,
            $longitude,
            is_numeric(data_get($result, 'matchConfidence.score')) ? (float) data_get($result, 'matchConfidence.score') : null,
            is_string($result['type'] ?? null) ? $result['type'] : null,
            is_string(data_get($result, 'address.freeformAddress')) ? data_get($result, 'address.freeformAddress') : null,
            TomTomAccounts::PROVIDER,
            is_array($entry) && is_numeric(data_get($entry, 'position.lat'))
                ? ['latitude' => (float) data_get($entry, 'position.lat'), 'longitude' => (float) data_get($entry, 'position.lon')]
                : null,
        );
    }
}
