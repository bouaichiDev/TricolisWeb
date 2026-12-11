<?php

use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Planning\Estimates\RouteEstimates;
use App\Modules\Planning\Models\TourRouteEstimate;
use App\Modules\Planning\Schedule\TourSchedule;
use App\Modules\Planning\TomTom\TomTomFailure;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Tests\Support\TomTomTours;

/**
 * Horaire d'une tournée (ETA) : dépôt → arrêts → dépôt, en un seul Calculate Route.
 * Organisation de test en Europe/Paris : 08:00 murale = 08:00+01:00 en novembre.
 */
beforeEach(function (): void {
    // Les tournées de test partent le 10/11/2026 : `departAt` n'est envoyé que pour un départ futur, l'horloge est donc figée la veille.
    $this->travelTo(now()->setDate(2026, 11, 9)->setTime(12, 0));
    $this->seed();
    Cache::flush();
    TomTomTours::enable();
    $this->organization = authOrganization();
    $this->compute = fn ($tour) => app(TourSchedule::class)->compute($tour)->schedule;
});

it('enchaîne segments, services et retour au dépôt en un seul appel', function (): void {
    $tour = TomTomTours::tour($this->organization, [['minutes' => 10], ['minutes' => 10]]);
    TomTomTours::fakeRoute([[9000, 900], [6000, 600], [12000, 1200]]);

    $schedule = ($this->compute)($tour);

    expect($schedule['stops'][0]['arrivalAt'])->toBe('2026-11-10T08:15:00+01:00')
        ->and($schedule['stops'][0]['departureAt'])->toBe('2026-11-10T08:25:00+01:00')
        ->and($schedule['stops'][1]['arrivalAt'])->toBe('2026-11-10T08:35:00+01:00')
        ->and($schedule['end']['arrivalAt'])->toBe('2026-11-10T09:05:00+01:00')
        ->and($schedule['summary'])->toMatchArray([
            'distanceMeters' => 27000, 'drivingSeconds' => 2700, 'serviceSeconds' => 1200,
            'waitingSeconds' => 0, 'breakSeconds' => 0, 'totalSeconds' => 3900, 'complete' => true,
        ])
        ->and($schedule['start']['name'])->toBe('Dépôt central');

    Http::assertSentCount(1);
    Http::assertSent(function (Request $request): bool {
        parse_str((string) parse_url($request->url(), PHP_URL_QUERY), $query);

        return str_contains($request->url(), 'calculateRoute/48.856600,2.352200:')
            && ($query['traffic'] ?? null) === 'true'
            && ($query['departAt'] ?? null) === '2026-11-10T08:00:00+01:00'
            && ($query['computeBestOrder'] ?? null) === 'false'
            && ($query['travelMode'] ?? null) === 'truck';
    });
});

it('compte le retard dû au trafic dans l’heure d’arrivée', function (): void {
    $tour = TomTomTours::tour($this->organization, [['minutes' => 0]]);
    TomTomTours::fakeRoute([[9000, 1500, 600], [9000, 900, 0]]);

    $schedule = ($this->compute)($tour);

    expect($schedule['stops'][0]['arrivalAt'])->toBe('2026-11-10T08:25:00+01:00')
        ->and($schedule['stops'][0]['leg']['trafficDelaySeconds'])->toBe(600)
        ->and($schedule['summary']['trafficDelaySeconds'])->toBe(600);
});

it('affiche le trajet en direct et enregistre les périodes uniquement au recalcul explicite', function (): void {
    config(['services.tomtom.storage_rights' => ['route_plan']]);
    $tour = TomTomTours::tour($this->organization, [['minutes' => 10], ['minutes' => 10]]);
    TomTomTours::fakeRoute([[9000, 901], [6000, 601], [12000, 1201]], 'no-store');
    $estimates = app(RouteEstimates::class);

    $live = $estimates->current($tour, live: true);
    expect($live['stale'])->toBeFalse()
        ->and($live['estimate']->geometry)->not->toBeEmpty()
        ->and($tour->periods()->where('period_type', 'driving')->count())->toBe(0);

    $estimates->recompute($tour, persistPeriods: true);

    $periods = $tour->periods()->where('period_type', 'driving')->orderBy('sequence')->get();
    expect($periods->pluck('distance_meters')->all())->toBe([9000, 6000, 12000])
        ->and($periods->pluck('travel_minutes')->all())->toBe([16, 11, 21])
        ->and($periods->pluck('tour_stop_id')->all())->toBe([
            ...$tour->stops()->orderBy('sequence')->pluck('id')->all(),
            null,
        ])
        ->and((int) $tour->refresh()->distance_meters)->toBe(27000)
        ->and((int) $tour->driving_time_minutes)->toBe(46)
        ->and(TourRouteEstimate::where('tour_id', $tour->id)->exists())->toBeFalse();

    Http::assertSentCount(2);
});

it('attend l’ouverture du créneau et signale un retard', function (): void {
    $tour = TomTomTours::tour($this->organization, [
        ['minutes' => 10, 'from' => '2026-11-10 09:00:00', 'to' => '2026-11-10 10:00:00'],
        ['minutes' => 10, 'from' => '2026-11-10 08:00:00', 'to' => '2026-11-10 09:00:00'],
    ]);
    TomTomTours::fakeRoute([[9000, 900], [6000, 600], [12000, 1200]]);

    $schedule = ($this->compute)($tour);

    expect($schedule['stops'][0]['waitingSeconds'])->toBe(2700)
        ->and($schedule['stops'][0]['serviceStartAt'])->toBe('2026-11-10T09:00:00+01:00')
        ->and($schedule['stops'][1]['late'])->toBeTrue()
        ->and($schedule['stops'][1]['latenessSeconds'])->toBe(1200)
        ->and(collect($schedule['alerts'])->pluck('code')->all())->toContain('late');
});

it('signale des créneaux incompatibles sans inventer de solution', function (): void {
    $tour = TomTomTours::tour($this->organization, [
        ['minutes' => 10, 'from' => '2026-11-10 08:00:00', 'to' => '2026-11-10 10:00:00', 'addressFrom' => '14:00:00', 'addressTo' => '16:00:00'],
    ]);
    TomTomTours::fakeRoute([[9000, 900], [9000, 900]]);

    $schedule = ($this->compute)($tour);

    expect(collect($schedule['alerts'])->pluck('code')->all())->toContain('incompatible_windows', 'late')
        ->and($schedule['stops'][0]['serviceStartAt'])->toBe('2026-11-10T14:00:00+01:00');
});

it('pose une pause quand le travail continu dépasse la règle', function (): void {
    $tour = TomTomTours::tour($this->organization, [['minutes' => 150], ['minutes' => 150]]);
    TomTomTours::fakeRoute([[9000, 900], [6000, 600], [12000, 1200]]);

    $schedule = ($this->compute)($tour);

    expect($schedule['summary']['breakSeconds'])->toBe(2700)
        ->and($schedule['breaks'])->toHaveCount(1)
        ->and($schedule['breaks'][0]['atStopId'])->toBe($schedule['stops'][1]['stopId'])
        ->and($schedule['summary']['totalSeconds'])->toBe(2700 + 18000 + 2700);
});

it('déroule une tournée sur plusieurs jours', function (): void {
    $tour = TomTomTours::tour($this->organization, [['minutes' => 60]], ['planned_start_at' => '2026-11-10 20:00:00']);
    TomTomTours::fakeRoute([[400000, 14400], [400000, 14400]]);

    $schedule = ($this->compute)($tour);

    expect($schedule['summary']['multiDay'])->toBeTrue()
        ->and($schedule['summary']['days'])->toBe(2)
        ->and($schedule['stops'][0]['dayOffset'])->toBe(1)
        ->and($schedule['end']['arrivalAt'])->toStartWith('2026-11-11T');
});

it('signale une charge au-delà de la capacité du véhicule', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create(['payload_capacity' => 100, 'volume_capacity' => 10]);
    $tour = TomTomTours::tour($this->organization, [['minutes' => 10]], ['vehicle_id' => $vehicle->id, 'total_weight' => 150]);
    TomTomTours::fakeRoute([[9000, 900], [9000, 900]]);

    $alert = collect(($this->compute)($tour)['alerts'])->firstWhere('code', 'capacity_exceeded');

    expect($alert)->toMatchArray(['dimension' => 'weightKg', 'load' => 150.0, 'capacity' => '100.0000']);
});

it('n’invente rien pour un arrêt sans coordonnées', function (): void {
    $tour = TomTomTours::tour($this->organization, [['minutes' => 10], ['lat' => null, 'lng' => null]]);
    Http::fake(['api.tomtom.com/search/2/*' => Http::response(['results' => []])]);
    // Trois points connus seulement : dépôt, arrêt 1, dépôt ; le segment qui enjambe l'arrêt 2 est écarté.
    TomTomTours::fakeRoute([[9000, 900], [9000, 900]]);

    $schedule = ($this->compute)($tour);

    expect($schedule['stops'][0]['arrivalAt'])->toBe('2026-11-10T08:15:00+01:00')
        ->and($schedule['stops'][1]['leg']['known'])->toBeFalse()
        ->and($schedule['stops'][1]['arrivalAt'])->toBeNull()
        ->and($schedule['end']['arrivalAt'])->toBeNull()
        ->and($schedule['summary']['complete'])->toBeFalse()
        ->and($schedule['summary']['drivingSeconds'])->toBe(900)
        ->and(collect($schedule['alerts'])->pluck('code')->all())->toContain('missing_coordinates');
});

it('rend une alerte, pas une route, quand TomTom n’en trouve pas', function (): void {
    $tour = TomTomTours::tour($this->organization, [['minutes' => 10]]);
    Http::fake(['api.tomtom.com/*' => Http::response(['detailedError' => ['code' => 'NO_ROUTE_FOUND']], 400)]);

    $schedule = ($this->compute)($tour);

    expect(collect($schedule['alerts'])->pluck('code')->all())->toContain('no_route')
        ->and($schedule['summary']['complete'])->toBeFalse();
});

it('lève une erreur typée quand TomTom est indisponible', function (): void {
    $tour = TomTomTours::tour($this->organization, [['minutes' => 10]]);
    Http::fake(['api.tomtom.com/*' => Http::response('', 503)]);

    expect(fn () => ($this->compute)($tour))->toThrow(TomTomFailure::class, 'TomTom indisponible');
    Http::assertSentCount(3);
});
