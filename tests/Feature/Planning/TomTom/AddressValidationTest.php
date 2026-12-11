<?php

use App\Modules\Integrations\Models\OrganizationApiConfiguration;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Planning\Services\GeocodingService;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Tests\Support\TomTomPlanning;
use Tests\Support\TomTomTours;

/**
 * `GET addresses/{address}/validate` : l'avis du géocodeur (trouvé, valide, score,
 * type de correspondance, point), **sans jamais modifier l'adresse**. Valide :
 * `Point Address` / `Address Range` et score ≥ `min_match_confidence`. Fournisseur
 * historique sans score : `valid: null`. Le géocodage d'une adresse sans point, lui,
 * n'écrit des coordonnées que pour une correspondance sûre.
 */
beforeEach(function (): void {
    Cache::flush();
    $this->seed();
    TomTomTours::enable();
    config(['services.tomtom.min_match_confidence' => 0.8]);
    $this->organization = authOrganization();
    $this->address = TomTomPlanning::address($this->organization, ['latitude' => 48.85, 'longitude' => 2.35]);
    $this->validate = fn ($address = null) => TomTomPlanning::admin($this, $this->organization)
        ->getJson('/api/v1/addresses/'.($address ?? $this->address)->id.'/validate');
    $this->geocoder = fn (float $score, string $type = 'Point Address') => Http::fake(['api.tomtom.com/search/2/structuredGeocode.json*' => Http::response(['results' => [[
        'type' => $type, 'matchConfidence' => ['score' => $score],
        'position' => ['lat' => 48.8601, 'lon' => 2.3402],
        'address' => ['freeformAddress' => '12 Rue des Oliviers, 75001 Paris'],
        'entryPoints' => [['type' => 'main', 'position' => ['lat' => 48.8602, 'lon' => 2.3403]]],
    ]]])]);
    $this->unchanged = fn () => expect((float) $this->address->fresh()->latitude)->toBe(48.85)
        ->and((float) $this->address->fresh()->longitude)->toBe(2.35);
});

it('déclare valide une correspondance sûre, sans toucher l’adresse', function (): void {
    ($this->geocoder)(0.95);

    $response = ($this->validate)()->assertOk();

    expect($response->json('data'))->toMatchArray([
        'addressId' => $this->address->id, 'provider' => 'tomtom', 'found' => true, 'valid' => true,
        'confidence' => 0.95, 'threshold' => 0.8, 'matchType' => 'Point Address',
        'formattedAddress' => '12 Rue des Oliviers, 75001 Paris',
        'position' => ['lat' => 48.8601, 'lng' => 2.3402], 'entryPoint' => ['lat' => 48.8602, 'lng' => 2.3403],
        'stored' => ['lat' => 48.85, 'lng' => 2.35],
    ])
        ->and($response->json('data.distanceFromStoredMeters'))->toBeGreaterThan(1000)
        ->and($response->getContent())->not->toContain(TomTomTours::KEY);
    ($this->unchanged)();
    Http::assertSent(fn ($request): bool => str_contains($request->url(), 'countryCode=FR') && str_contains($request->url(), 'streetName='));
});

it('déclare non valide un score trop faible ou un type imprécis, sans toucher l’adresse', function (float $score, string $type): void {
    ($this->geocoder)($score, $type);

    ($this->validate)()->assertOk()
        ->assertJsonPath('data.found', true)
        ->assertJsonPath('data.valid', false)
        ->assertJsonPath('data.matchType', $type)
        ->assertJsonPath('data.position', ['lat' => 48.8601, 'lng' => 2.3402]);

    ($this->unchanged)();
})->with([
    'score faible' => [0.5, 'Point Address'],
    'rue seulement' => [0.95, 'Street'],
]);

it('dit « non trouvé » quand TomTom ne rend rien', function (): void {
    Http::fake(['api.tomtom.com/*' => Http::response(['results' => []])]);

    ($this->validate)()->assertOk()->assertJsonPath('data.found', false)->assertJsonPath('data.valid', false)
        ->assertJsonPath('data.position', null);
    ($this->unchanged)();
});

it('rend valid: null avec le fournisseur historique, qui ne donne pas de score', function (): void {
    OrganizationApiConfiguration::create([
        'organization_id' => $this->organization->id, 'code' => GeocodingService::CONFIGURATION_CODE, 'name' => 'Géocodage',
        'base_url' => 'https://gps.example.test', 'auth_type' => 'none',
        'settings' => ['path' => '/getLocation', 'queryKey' => 'adress'], 'timeout_seconds' => 10, 'is_active' => true,
    ]);
    Http::fake(['gps.example.test/*' => Http::response('<Result><Lat>48.8601</Lat><Lng>2.3402</Lng></Result>')]);

    ($this->validate)()->assertOk()
        ->assertJsonPath('data.provider', 'configured')
        ->assertJsonPath('data.found', true)
        ->assertJsonPath('data.valid', null)
        ->assertJsonPath('data.confidence', null);

    ($this->unchanged)();
    Http::assertNotSent(fn ($request): bool => str_contains($request->url(), 'tomtom'));
});

it('rend 429 quand le quota de géocodage est épuisé', function (): void {
    Http::fake(['api.tomtom.com/*' => Http::response('<h1>Developer Over Rate</h1>', 403)]);

    $response = ($this->validate)()->assertStatus(429)->assertJsonPath('errors.code', 'quota_exceeded');

    expect($response->getContent())->not->toContain(TomTomTours::KEY);
    ($this->unchanged)();
});

it('cache l’adresse d’une autre organisation (404) et refuse un membre sans droit (403)', function (): void {
    $foreign = TomTomPlanning::address(Organization::factory()->create());

    ($this->validate)($foreign)->assertNotFound();
    TomTomPlanning::powerless($this, $this->organization)
        ->getJson("/api/v1/addresses/{$this->address->id}/validate")->assertForbidden();

    Http::assertNothingSent();
});

it('sans droit de conservation, n’écrit jamais un point TomTom sur l’adresse', function (): void {
    $address = TomTomPlanning::address($this->organization, ['latitude' => null, 'longitude' => null]);
    ($this->geocoder)(0.9);

    expect(app(GeocodingService::class)->locate($address, $this->organization->id))->toBeFalse()
        ->and($address->fresh()->latitude)->toBeNull();
    Http::assertNothingSent();
});

it('au géocodage, avec le droit, n’écrit des coordonnées que pour une correspondance sûre', function (float $score, bool $written): void {
    config(['services.tomtom.storage_rights' => ['geocodes']]);
    $address = TomTomPlanning::address($this->organization, ['latitude' => null, 'longitude' => null]);
    ($this->geocoder)($score);

    expect(app(GeocodingService::class)->locate($address, $this->organization->id))->toBe($written)
        ->and($address->fresh()->latitude === null)->toBe(! $written);

    if ($written) {
        expect((float) $address->fresh()->latitude)->toBe(48.8601)->and((float) $address->fresh()->longitude)->toBe(2.3402);
    }
})->with([
    'score sûr' => [0.9, true],
    'score faible' => [0.5, false],
]);
