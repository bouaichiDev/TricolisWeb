<?php

use App\Modules\Planning\Estimates\RouteEstimates;
use App\Modules\Planning\Models\TourRouteEstimate;
use Illuminate\Support\Facades\Cache;
use Tests\Support\MobileUsers;
use Tests\Support\TomTomTours;

/**
 * L'horaire estimé dans la synchronisation du chauffeur : `route` par tournée et
 * `estimate` par arrêt quand un estimé valable existe ; `null` sinon (absent,
 * périmé ou expiré). Jamais la clé TomTom.
 */
beforeEach(function (): void {
    // Les tournées de test partent le 10/11/2026 : l'horloge est figée la veille.
    $this->travelTo(now()->setDate(2026, 11, 9)->setTime(12, 0));
    $this->seed();
    Cache::flush();
    TomTomTours::enable();
    $this->organization = authOrganization();
    [, $driver] = MobileUsers::driver($this->organization);
    $this->tour = TomTomTours::tour($this->organization, [['minutes' => 10], ['minutes' => 10]], [
        'driver_id' => $driver->id, 'status' => 'planned', 'tour_number' => 'T-ETA',
    ]);
    $this->bare = TomTomTours::tour($this->organization, [['minutes' => 10]], [
        'driver_id' => $driver->id, 'status' => 'planned', 'tour_number' => 'T-SANS',
    ]);
    TomTomTours::fakeRoute([[9000, 900], [6000, 600], [12000, 1200]]);
    app(RouteEstimates::class)->recompute($this->tour);
    $this->bootstrap = fn () => $this->withHeaders(MobileUsers::headers($this, 'chauffeur@depot.test'))
        ->getJson('/api/v1/mobile/sync/bootstrap?scope=driver')->assertOk();
});

it('sert la route de la tournée et l’horaire de chaque arrêt', function (): void {
    $response = ($this->bootstrap)();
    $tours = collect($response->json('entities.tours'))->keyBy('number');
    $stops = collect($response->json('entities.tourStops'))->where('tourId', $this->tour->id)->sortBy('sequence')->values();

    expect($tours['T-ETA']['route'])->toMatchArray([
        'provider' => 'tomtom', 'distanceMeters' => 27000, 'drivingSeconds' => 2700, 'serviceSeconds' => 1200,
        'waitingSeconds' => 0, 'breakSeconds' => 0, 'totalSeconds' => 3900, 'complete' => true,
    ])
        ->and($tours['T-ETA']['route']['computedAt'])->toBe(now()->toIso8601String())
        ->and($tours['T-ETA']['route']['start'])->toBe(['name' => 'Dépôt central', 'lat' => TomTomTours::DEPOT[0], 'lng' => TomTomTours::DEPOT[1]])
        // Le retour au dépôt est servi : l'appareil le compte dans « ce qui reste à rouler ».
        ->and($tours['T-ETA']['route']['end'])->toMatchArray(['name' => 'Dépôt central', 'legDistanceMeters' => 12000, 'legSeconds' => 1200])
        ->and($tours['T-ETA']['route']['geometry'])->not->toBeEmpty()
        ->and($stops[0]['estimate'])->toBe([
            'arrivalAt' => '2026-11-10T08:15:00+01:00', 'serviceStartAt' => '2026-11-10T08:15:00+01:00', 'serviceSeconds' => 600,
            'departureAt' => '2026-11-10T08:25:00+01:00', 'legDistanceMeters' => 9000, 'legSeconds' => 900,
            'waitingSeconds' => 0, 'late' => false,
        ])
        ->and($stops[1]['estimate']['arrivalAt'])->toBe('2026-11-10T08:35:00+01:00')
        ->and($stops[1]['estimate']['legDistanceMeters'])->toBe(6000)
        ->and($response->getContent())->not->toContain(TomTomTours::KEY);
});

it('rend null pour une tournée sans estimé et pour ses arrêts', function (): void {
    $response = ($this->bootstrap)();
    $bare = collect($response->json('entities.tours'))->firstWhere('number', 'T-SANS');
    $stops = collect($response->json('entities.tourStops'))->where('tourId', $this->bare->id);

    expect($bare)->toHaveKey('route')
        ->and($bare['route'])->toBeNull()
        ->and($stops)->toHaveCount(1)
        ->and($stops->first())->toHaveKey('estimate')
        ->and($stops->first()['estimate'])->toBeNull();
});

it('ne sert ni un estimé périmé ni un estimé expiré', function (array $attributes): void {
    TourRouteEstimate::where('tour_id', $this->tour->id)->update($attributes);

    $response = ($this->bootstrap)();
    $tour = collect($response->json('entities.tours'))->firstWhere('number', 'T-ETA');

    expect($tour['route'])->toBeNull()
        ->and(collect($response->json('entities.tourStops'))->where('tourId', $this->tour->id)->pluck('estimate')->filter()->all())->toBe([]);
})->with([
    'périmé' => [['stale_at' => '2026-11-09 12:00:00']],
    'expiré' => [['expires_at' => '2026-11-09 11:00:00']],
]);
