<?php

use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Planning\Estimates\RouteEstimates;
use App\Modules\Planning\Jobs\RecomputeRouteEstimateJob;
use App\Modules\Planning\Models\TourRouteEstimate;
use App\Modules\Planning\Schedule\TourScheduleInputs;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Tests\Support\TomTomPlanning;
use Tests\Support\TomTomTours;

/**
 * Les remorques attelées font partie de ce que TomTom reçoit (hauteur, longueur,
 * poids total) : les atteler, les détacher ou les modifier périme l'estimé.
 */
beforeEach(function (): void {
    $this->travelTo(now()->setDate(2026, 11, 9)->setTime(12, 0));
    $this->seed();
    Cache::flush();
    TomTomTours::enable();
    $this->organization = authOrganization();
    $this->vehicle = Vehicle::factory()->forOrganization($this->organization)->create([
        'coupling_type' => 'fifth_wheel', 'height_m' => '3.50', 'length_m' => '7.00', 'gross_weight_kg' => 19000,
    ]);
    $this->tour = TomTomTours::tour($this->organization, [['minutes' => 10], ['minutes' => 10]]);
    $this->tour->update(['vehicle_id' => $this->vehicle->id]);
    $this->trailer = Trailer::factory()->forOrganization($this->organization)->create([
        'coupling_type' => 'fifth_wheel', 'height_m' => '3.90', 'length_m' => '8.00', 'gross_weight_kg' => 10000,
    ]);
    TomTomTours::fakeRoute([[9000, 900], [6000, 600], [12000, 1200]]);
    app(RouteEstimates::class)->recompute($this->tour);
    Queue::fake();
    $this->staleAt = fn () => TourRouteEstimate::where('tour_id', $this->tour->id)->value('stale_at');
    $this->link = fn () => DB::table('tour_trailers')->insert([
        'id' => (string) Str::ulid(), 'tour_id' => $this->tour->id, 'trailer_id' => $this->trailer->id, 'position' => 1,
    ]);
});

it('sends the combination height to TomTom', function (): void {
    ($this->link)();

    $input = app(TourScheduleInputs::class)->for($this->tour->fresh());

    expect($input->vehicleParameters)->toMatchArray(['vehicleHeight' => '3.90', 'vehicleLength' => '15.00', 'vehicleWeight' => '29000']);
});

it('sums the capacity of the whole combination in the schedule input', function (): void {
    $this->vehicle->update(['payload_capacity' => 1000, 'volume_capacity' => 10]);
    $this->trailer->update(['payload_capacity' => 500, 'volume_capacity' => 5]);
    ($this->link)();

    $input = app(TourScheduleInputs::class)->for($this->tour->fresh());

    expect($input->capacity)->toBe(['weightKg' => '1500.0000', 'volumeM3' => '15.0000']);
});

it('périme l’estimé quand une remorque est attelée', function (): void {
    TomTomPlanning::admin($this, $this->organization)
        ->postJson("/api/v1/tours/{$this->tour->id}/trailers", ['trailerId' => $this->trailer->id])->assertCreated();

    expect(($this->staleAt)())->not->toBeNull()
        ->and(app(RouteEstimates::class)->upToDate($this->tour->fresh()))->toBeFalse();
    Queue::assertPushed(RecomputeRouteEstimateJob::class);
});

it('périme l’estimé quand une remorque est détachée', function (): void {
    ($this->link)();
    TourRouteEstimate::where('tour_id', $this->tour->id)->update(['stale_at' => null]);

    TomTomPlanning::admin($this, $this->organization)
        ->deleteJson("/api/v1/tours/{$this->tour->id}/trailers/{$this->trailer->id}")->assertSuccessful();

    expect(($this->staleAt)())->not->toBeNull();
});

it('périme l’estimé quand la remorque attelée change de hauteur', function (): void {
    ($this->link)();
    TourRouteEstimate::where('tour_id', $this->tour->id)->update(['stale_at' => null]);

    TomTomPlanning::admin($this, $this->organization)
        ->patchJson("/api/v1/trailers/{$this->trailer->id}", ['heightM' => 4.0])->assertOk();

    expect(($this->staleAt)())->not->toBeNull();
});
