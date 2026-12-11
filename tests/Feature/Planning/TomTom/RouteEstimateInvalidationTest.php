<?php

use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Planning\Estimates\RouteEstimates;
use App\Modules\Planning\Jobs\RecomputeRouteEstimateJob;
use App\Modules\Planning\Models\TourOptimizationProposal;
use App\Modules\Planning\Models\TourRouteEstimate;
use App\Modules\Tours\Models\TourStopService;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Tests\Support\TomTomPlanning;
use Tests\Support\TomTomTours;

/**
 * Un estimé rangé devient périmé (`stale_at`) dès que la tournée change d'une façon
 * qui change l'horaire, et un recalcul différé part en file. Un changement sans effet
 * sur l'horaire ne coûte rien. La purge efface ce qui a expiré (CGU : cache borné).
 */
beforeEach(function (): void {
    // Les tournées de test partent le 10/11/2026 : l'horloge est figée la veille.
    $this->travelTo(now()->setDate(2026, 11, 9)->setTime(12, 0));
    $this->seed();
    Cache::flush();
    TomTomTours::enable();
    $this->organization = authOrganization();
    $this->tour = TomTomTours::tour($this->organization, [['minutes' => 10], ['minutes' => 10]]);
    [$this->s1, $this->s2] = $this->tour->stops()->orderBy('sequence')->get()->all();
    TomTomTours::fakeRoute([[9000, 900], [6000, 600], [12000, 1200]]);
    app(RouteEstimates::class)->recompute($this->tour);
    Queue::fake();
    $this->staleAt = fn () => TourRouteEstimate::where('tour_id', $this->tour->id)->value('stale_at');
});

it('part d’un estimé à jour', function (): void {
    expect(($this->staleAt)())->toBeNull()
        ->and(app(RouteEstimates::class)->upToDate($this->tour))->toBeTrue();
});

it('périme l’estimé quand l’horaire change', function (Closure $change): void {
    $change->call($this);

    expect(($this->staleAt)())->not->toBeNull()
        ->and(app(RouteEstimates::class)->upToDate($this->tour->refresh()))->toBeFalse();
    Queue::assertPushed(RecomputeRouteEstimateJob::class, fn (RecomputeRouteEstimateJob $job): bool => $job->tourId === $this->tour->id);
})->with([
    'ordre des arrêts' => [function (): void {
        TomTomPlanning::admin($this, $this->organization)
            ->postJson("/api/v1/tours/{$this->tour->id}/stops/reorder", ['ids' => [$this->s2->id, $this->s1->id]])->assertSuccessful();
    }],
    'arrêt ajouté' => [fn () => TomTomTours::stop($this->tour, 3, ['minutes' => 5])],
    'arrêt retiré' => [fn () => $this->s2->delete()],
    'service retiré' => [fn () => TourStopService::where('tour_stop_id', $this->s1->id)->sole()->delete()],
    'service désactivé' => [fn () => TourStopService::where('tour_stop_id', $this->s1->id)->sole()->update(['is_active_assignment' => false])],
    'durée de service' => [fn () => TourStopService::where('tour_stop_id', $this->s1->id)->sole()->orderService->update(['required_time_minutes' => 45])],
    'créneau demandé' => [fn () => TourStopService::where('tour_stop_id', $this->s1->id)->sole()->orderService->update(['requested_from' => '2026-11-10 10:00:00'])],
    'adresse déplacée' => [fn () => $this->s1->address->update(['latitude' => 48.70])],
    'véhicule changé' => [fn () => $this->tour->update(['vehicle_id' => Vehicle::factory()->forOrganization($this->organization)->create()->id])],
    'départ prévu' => [fn () => $this->tour->update(['planned_start_at' => '2026-11-10 09:00:00'])],
    'arrêt passé' => [fn () => $this->s1->update(['status' => 'skipped'])],
]);

it('périme l’estimé quand la capacité du véhicule affecté change', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create(['payload_capacity' => 1000]);
    $this->tour->update(['vehicle_id' => $vehicle->id]);
    TourRouteEstimate::where('tour_id', $this->tour->id)->update(['stale_at' => null]);
    Queue::fake();

    $vehicle->update(['payload_capacity' => 500]);

    expect(($this->staleAt)())->not->toBeNull();
    Queue::assertPushed(RecomputeRouteEstimateJob::class);
});

it('ne périme rien pour un changement sans effet sur l’horaire', function (): void {
    $this->tour->update(['instructions' => 'Sonner deux fois']);
    $this->s1->address->update(['name' => 'Nouveau nom']);

    expect(($this->staleAt)())->toBeNull();
    Queue::assertNothingPushed();
});

it('recalcule en file l’estimé périmé, et seulement lui', function (): void {
    $this->s1->address->update(['latitude' => 48.70]);
    $this->travel(1)->minutes();

    app()->call([new RecomputeRouteEstimateJob($this->tour->id), 'handle']);

    $estimate = TourRouteEstimate::where('tour_id', $this->tour->id)->sole();
    expect($estimate->stale_at)->toBeNull()
        ->and($estimate->computed_at->toIso8601String())->toBe(now()->toIso8601String())
        ->and(app(RouteEstimates::class)->upToDate($this->tour))->toBeTrue();

    // Déjà à jour : le Job suivant ne paie rien.
    app()->call([new RecomputeRouteEstimateJob($this->tour->id), 'handle']);
    Http::assertSentCount(2);
});

it('ne sert pas au calcul d’une tournée close', function (): void {
    $this->tour->update(['status' => 'completed']);
    TourRouteEstimate::where('tour_id', $this->tour->id)->update(['stale_at' => now()]);

    app()->call([new RecomputeRouteEstimateJob($this->tour->id), 'handle']);

    expect(($this->staleAt)())->not->toBeNull();
    Http::assertSentCount(1);
});

it('purge les estimés et propositions expirés, garde les autres', function (): void {
    $other = TomTomTours::tour($this->organization, [['minutes' => 10]]);
    TomTomPlanning::estimate($other, ['expires_at' => now()->subSecond()]);
    $proposal = fn (string $expiresAt) => TourOptimizationProposal::create([
        'organization_id' => $this->organization->id, 'tour_id' => $this->tour->id, 'base_hash' => str_repeat('0', 64),
        'provider' => 'tomtom', 'status' => 'superseded', 'current_sequence' => [], 'proposed_sequence' => [],
        'current_metrics' => [], 'proposed_metrics' => [], 'gains' => [], 'locked_stop_ids' => [], 'expires_at' => $expiresAt,
    ]);
    $expired = $proposal(now()->subMinute()->toDateTimeString());
    $alive = $proposal(now()->addMinute()->toDateTimeString());

    $this->artisan('tricolis:purge-route-estimates')->assertSuccessful();

    expect(TourRouteEstimate::where('tour_id', $other->id)->exists())->toBeFalse()
        ->and(TourRouteEstimate::where('tour_id', $this->tour->id)->exists())->toBeTrue()
        ->and(TourOptimizationProposal::find($expired->id))->toBeNull()
        ->and(TourOptimizationProposal::find($alive->id))->not->toBeNull();
});

it('efface, sans droit, les chiffres TomTom d’une proposition rangée avant le réglage', function (): void {
    $proposal = TourOptimizationProposal::create([
        'organization_id' => $this->organization->id, 'tour_id' => $this->tour->id, 'base_hash' => str_repeat('0', 64),
        'provider' => 'tomtom', 'status' => 'pending', 'current_sequence' => ['a', 'b'], 'proposed_sequence' => ['b', 'a'],
        'current_metrics' => ['distanceMeters' => 9000], 'proposed_metrics' => ['distanceMeters' => 7000, 'violations' => ['capacity' => 0]],
        'gains' => ['distanceMeters' => 2000, 'improved' => true], 'locked_stop_ids' => [], 'expires_at' => now()->addMinutes(30),
    ]);

    $this->artisan('tricolis:purge-route-estimates')->assertSuccessful();

    $proposal->refresh();
    expect($proposal->current_metrics)->toBe([])->and($proposal->proposed_metrics)->toBe([])
        ->and($proposal->gains)->toEqual(['improved' => true, 'blocking' => false])
        ->and($proposal->proposed_sequence)->toBe(['b', 'a']);
});
