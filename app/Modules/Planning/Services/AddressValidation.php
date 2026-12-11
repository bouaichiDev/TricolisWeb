<?php

declare(strict_types=1);

namespace App\Modules\Planning\Services;

use App\Modules\Addresses\Models\Address;
use App\Modules\Planning\DTOs\GeocodeMatch;
use App\Modules\Planning\TomTom\TomTomAccounts;
use App\Modules\Planning\TomTom\TomTomFailure;
use App\Modules\Planning\TomTom\TomTomGeocoder;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Ce que le géocodeur pense d'une adresse, **sans la modifier**.
 *
 * TomTom : type de correspondance et `matchConfidence.score` ; valide si
 * `Point Address` / `Address Range` et score ≥ `services.tomtom.min_match_confidence`
 * (aucun seuil officiel : à calibrer). Fournisseur historique : un point, sans
 * score — `valid` vaut alors `null` (inconnu), jamais vrai par défaut.
 */
final readonly class AddressValidation
{
    public function __construct(
        private TomTomAccounts $accounts,
        private TomTomGeocoder $tomtom,
        private GeocodingService $geocoding,
    ) {}

    /**
     * @return array<string, mixed>
     *
     * @throws TomTomFailure
     */
    public function validate(Address $address, string $organizationId): array
    {
        $account = $this->accounts->for($organizationId, GeocodingService::CONFIGURATION_CODE);
        [$provider, $match] = $account !== null
            ? [TomTomAccounts::PROVIDER, $this->tomtom->match($account, $address)]
            : $this->legacy($address, $organizationId);
        $stored = $address->latitude === null || $address->longitude === null
            ? null
            : ['lat' => (float) $address->latitude, 'lng' => (float) $address->longitude];

        return [
            'addressId' => $address->id,
            'provider' => $provider,
            'found' => $match !== null,
            'valid' => $match === null ? false : ($match->confidence === null ? null : $match->precise()),
            'confidence' => $match?->confidence,
            'threshold' => (float) config('services.tomtom.min_match_confidence', 0.8),
            'matchType' => $match?->type,
            'formattedAddress' => $match?->formattedAddress,
            'position' => $match === null ? null : ['lat' => $match->latitude, 'lng' => $match->longitude],
            'entryPoint' => $match?->entryPoint === null ? null : ['lat' => $match->entryPoint['latitude'], 'lng' => $match->entryPoint['longitude']],
            'stored' => $stored,
            // Écart à vol d'oiseau entre le point rangé et le point trouvé : une mesure, pas un trajet.
            'distanceFromStoredMeters' => $match === null || $stored === null ? null : self::haversine($stored['lat'], $stored['lng'], $match->latitude, $match->longitude),
        ];
    }

    /** @return array{0: ?string, 1: ?GeocodeMatch} */
    private function legacy(Address $address, string $organizationId): array
    {
        $configuration = $this->geocoding->configurationFor($organizationId);
        $query = $this->geocoding->describe($address);

        if ($configuration === null || $query === '') {
            return [null, null];
        }

        [$url, $key] = $this->geocoding->endpoint($configuration);

        try {
            $response = Http::timeout($configuration->timeout_seconds)->get($url, [$key => $query]);
        } catch (Throwable) {
            return ['configured', null];
        }

        $point = $response->successful() ? $this->geocoding->parse($response->body()) : null;

        return ['configured', $point === null ? null : new GeocodeMatch($point[0], $point[1], null, null, null, 'configured')];
    }

    private static function haversine(float $lat1, float $lng1, float $lat2, float $lng2): int
    {
        $a = sin(deg2rad($lat2 - $lat1) / 2) ** 2 + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin(deg2rad($lng2 - $lng1) / 2) ** 2;

        return (int) round(6_371_000 * 2 * atan2(sqrt($a), sqrt(1 - $a)));
    }
}
