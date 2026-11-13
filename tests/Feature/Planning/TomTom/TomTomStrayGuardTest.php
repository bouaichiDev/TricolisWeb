<?php

use App\Modules\Planning\Services\GeocodingService;
use App\Modules\Planning\TomTom\TomTomAccounts;
use Illuminate\Support\Facades\Http;
use Tests\Support\TomTomTours;

/**
 * En test **sans** interdiction des requêtes non simulées (parcours Playwright sur
 * `artisan serve`), TomTom n'est jamais choisi, même avec une clé serveur : le
 * fournisseur historique répond, aucun appel réel n'est tenté et rien ne casse.
 */
beforeEach(function (): void {
    $this->seed();
    $this->organization = authOrganization();
    config(['services.tomtom.key' => TomTomTours::KEY]);
    // Enregistre tout appel sortant, sans l'interdire.
    Http::fake(['*' => Http::response('', 500)]);
    Http::preventStrayRequests(false);
});

it('ne choisit pas TomTom quand les requêtes non simulées sont permises', function (): void {
    expect(app(TomTomAccounts::class)->for($this->organization->id, GeocodingService::CONFIGURATION_CODE))->toBeNull();

    Http::preventStrayRequests();

    expect(app(TomTomAccounts::class)->for($this->organization->id, GeocodingService::CONFIGURATION_CODE))->not->toBeNull();
});

it('crée une adresse sans aucun appel HTTP', function (): void {
    $this->actingAs(authUser(), 'sanctum')->withHeaders(['X-Organization-Id' => $this->organization->id])
        ->postJson('/api/v1/addresses', ['addressLine1' => '12 rue des Oliviers', 'city' => 'Paris', 'country' => 'FR'])
        ->assertCreated()
        ->assertJsonPath('data.addressLine1', '12 rue des Oliviers');

    Http::assertNothingSent();
});
