<?php

use App\Modules\Organizations\Models\Organization;
use App\Modules\Planning\Jobs\RecomputeRouteEstimateJob;
use App\Modules\Planning\Models\TourRouteEstimate;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Tests\Support\TomTomPlanning;
use Tests\Support\TomTomTours;

/**
 * API de l'horaire estimé : `GET tours/{tour}/route-estimate` (avec ou sans `live=1`)
 * et `POST …/recalculate`. Périmètre d'organisation, permissions, erreurs TomTom
 * traduites (429 quota, 503 indisponible, 502 clé) et **jamais la clé** dans la réponse.
 */
beforeEach(function (): void {
    // Les tournées de test partent le 10/11/2026 : l'horloge est figée la veille.
    $this->travelTo(now()->setDate(2026, 11, 9)->setTime(12, 0));
    $this->seed();
    Cache::flush();
    Queue::fake();
    TomTomTours::enable();
    $this->organization = authOrganization();
    $this->tour = TomTomTours::tour($this->organization, [['minutes' => 10], ['minutes' => 10]]);
    $this->show = fn (string $query = '') => TomTomPlanning::admin($this, $this->organization)
        ->getJson("/api/v1/tours/{$this->tour->id}/route-estimate".$query);
    $this->recalculate = fn () => TomTomPlanning::admin($this, $this->organization)
        ->postJson("/api/v1/tours/{$this->tour->id}/route-estimate/recalculate");
});

it('sans estimé, rend des valeurs vides et met un recalcul en file sans appeler TomTom', function (): void {
    $response = ($this->show)()->assertOk();

    expect($response->json('data'))->toMatchArray([
        'tourId' => $this->tour->id, 'computedAt' => null, 'stale' => true, 'queued' => true,
        'complete' => false, 'stops' => [], 'geometry' => [],
    ]);
    Queue::assertPushed(RecomputeRouteEstimateJob::class, fn (RecomputeRouteEstimateJob $job): bool => $job->tourId === $this->tour->id);
    Http::assertNothingSent();
});

it('en direct, calcule, range et rend l’horaire sans jamais la clé', function (): void {
    TomTomTours::fakeRoute([[9000, 900], [6000, 600], [12000, 1200]]);

    $response = ($this->show)('?live=1')->assertOk();

    expect($response->json('data'))->toMatchArray(['provider' => 'tomtom', 'stale' => false, 'queued' => false, 'complete' => true])
        ->and($response->json('data.stops.0.arrivalAt'))->toBe('2026-11-10T08:15:00+01:00')
        ->and($response->json('data.end.arrivalAt'))->toBe('2026-11-10T09:05:00+01:00')
        ->and($response->json('data.summary.distanceMeters'))->toBe(27000)
        ->and($response->json('data.geometry'))->not->toBeEmpty()
        ->and($response->getContent())->not->toContain(TomTomTours::KEY)
        ->and($response->getContent())->not->toContain('api.tomtom.com')
        ->and(TourRouteEstimate::where('tour_id', $this->tour->id)->exists())->toBeTrue();

    // Relu ensuite sans `live` : l'estimé rangé suffit, aucun nouvel appel.
    ($this->show)()->assertOk()->assertJsonPath('data.stale', false)->assertJsonPath('data.queued', false);
    Http::assertSentCount(1);
    Queue::assertNothingPushed();
});

it('recalcule à la demande sans ranger les chiffres TomTom sur la tournée, faute de droit', function (): void {
    TomTomTours::fakeRoute([[9000, 900], [6000, 600], [12000, 1200]]);

    $response = ($this->recalculate)()->assertOk();

    expect($response->json('data.summary.drivingSeconds'))->toBe(2700)
        ->and($this->tour->periods()->where('period_type', 'driving')->count())->toBe(0)
        ->and((int) $this->tour->refresh()->distance_meters)->toBe(0);
});

it('recalcule à la demande et enregistre les périodes de conduite, avec le droit', function (): void {
    config(['services.tomtom.storage_rights' => ['route_plan']]);
    TomTomTours::fakeRoute([[9000, 900], [6000, 600], [12000, 1200]]);

    $response = ($this->recalculate)()->assertOk();

    expect($response->json('data'))->toMatchArray(['stale' => false, 'queued' => false, 'complete' => true])
        ->and($response->json('data.summary.drivingSeconds'))->toBe(2700)
        ->and($response->getContent())->not->toContain(TomTomTours::KEY)
        ->and($this->tour->periods()->where('period_type', 'driving')->count())->toBe(3)
        ->and((int) $this->tour->refresh()->distance_meters)->toBe(27000);
});

it('signale un estimé périmé, le rend quand même et relance le calcul', function (): void {
    TomTomPlanning::estimate($this->tour, ['inputs_hash' => str_repeat('f', 64)]);

    ($this->show)()->assertOk()->assertJsonPath('data.stale', true)->assertJsonPath('data.queued', true)
        ->assertJsonPath('data.summary.distanceMeters', 1000);

    expect(TourRouteEstimate::where('tour_id', $this->tour->id)->value('stale_at'))->not->toBeNull();
    Queue::assertPushed(RecomputeRouteEstimateJob::class);
});

it('efface un estimé expiré au lieu de le servir', function (): void {
    TomTomPlanning::estimate($this->tour, ['expires_at' => now()->subMinute()]);

    ($this->show)()->assertOk()->assertJsonPath('data.computedAt', null)->assertJsonPath('data.summary', null);

    expect(TourRouteEstimate::where('tour_id', $this->tour->id)->exists())->toBeFalse();
});

it('traduit les échecs TomTom en code stable, sans clé ni estimé rangé', function (int $status, string $body, int $expected, string $code, int $calls): void {
    Http::fake(['api.tomtom.com/*' => Http::response($body, $status)]);

    foreach ([fn () => ($this->recalculate)(), fn () => ($this->show)('?live=1')] as $call) {
        $response = $call()->assertStatus($expected)->assertJsonPath('errors.code', $code);
        expect($response->getContent())->not->toContain(TomTomTours::KEY);
    }

    Http::assertSentCount(2 * $calls);
    expect(TourRouteEstimate::where('tour_id', $this->tour->id)->exists())->toBeFalse();
})->with([
    '429 persistant' => [429, '{"error":"Too many requests"}', 429, 'quota_exceeded', 3],
    '403 de quota' => [403, '<h1>Developer Over Rate</h1>', 429, 'quota_exceeded', 1],
    '503' => [503, '', 503, 'unavailable', 3],
    '403 de clé' => [403, '<h1>Developer Inactive</h1>', 502, 'invalid_key', 1],
]);

it('cache la tournée d’une autre organisation (404)', function (): void {
    $foreign = TomTomTours::tour(Organization::factory()->create(), [['minutes' => 10]]);
    TomTomPlanning::estimate($foreign);
    $api = TomTomPlanning::admin($this, $this->organization);

    $api->getJson("/api/v1/tours/{$foreign->id}/route-estimate")->assertNotFound();
    $api->getJson("/api/v1/tours/{$foreign->id}/route-estimate?live=1")->assertNotFound();
    $api->postJson("/api/v1/tours/{$foreign->id}/route-estimate/recalculate")->assertNotFound();

    Http::assertNothingSent();
});

it('refuse un membre sans permission (403)', function (): void {
    $api = TomTomPlanning::powerless($this, $this->organization);

    $api->getJson("/api/v1/tours/{$this->tour->id}/route-estimate")->assertForbidden();
    $api->postJson("/api/v1/tours/{$this->tour->id}/route-estimate/recalculate")->assertForbidden();

    Http::assertNothingSent();
    Queue::assertNothingPushed();
});
