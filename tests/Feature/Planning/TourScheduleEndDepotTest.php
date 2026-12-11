<?php

use App\Modules\Addresses\Models\Address;
use App\Modules\Addresses\Models\EntityAddress;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Planning\Estimates\RouteEstimates;
use App\Modules\Planning\Jobs\RecomputeRouteEstimateJob;
use App\Modules\Planning\Models\TourRouteEstimate;
use App\Modules\Planning\Schedule\TourScheduleInputs;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Queue;
use Tests\Support\TomTomTours;

beforeEach(function (): void {
    $this->travelTo(now()->setDate(2026, 11, 9)->setTime(12, 0));
    $this->seed();
    Cache::flush();
    TomTomTours::enable();
    $this->organization = authOrganization();
    $this->tour = TomTomTours::tour($this->organization, [['minutes' => 10]]);
    $this->returnDepot = function (?array $coordinates = [45.75, 4.85]) {
        $depot = Depot::factory()->create(['agency_id' => $this->tour->agency_id, 'name' => 'Dépôt retour']);
        if ($coordinates !== null) {
            $address = Address::factory()->create(['latitude' => $coordinates[0], 'longitude' => $coordinates[1]]);
            EntityAddress::create([
                'organization_id' => $this->organization->id, 'address_id' => $address->id,
                'entity_type' => 'depot', 'entity_id' => $depot->id, 'is_default' => true,
            ]);
        }

        return $depot;
    };
    $this->input = fn () => app(TourScheduleInputs::class)->for($this->tour->fresh());
});

it('ends at the return depot of the vehicle', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create(['end_depot_id' => ($this->returnDepot)()->id]);
    $this->tour->update(['vehicle_id' => $vehicle->id]);

    $input = ($this->input)();

    expect([$input->end->latitude, $input->end->longitude])->toBe([45.75, 4.85])
        ->and($input->end->name)->toBe('Dépôt retour')
        ->and([$input->start->latitude, $input->start->longitude])->toBe(TomTomTours::DEPOT);
});

it('ends at the start depot without a return depot', function (): void {
    $this->tour->update(['vehicle_id' => Vehicle::factory()->forOrganization($this->organization)->create()->id]);

    $input = ($this->input)();

    expect($input->end)->toEqual($input->start);
});

it('ends at the start depot when the return depot is the tour depot', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create(['end_depot_id' => $this->tour->depot_id]);
    $this->tour->update(['vehicle_id' => $vehicle->id]);

    $input = ($this->input)();

    expect($input->end)->toEqual($input->start);
});

it('falls back to the start point when the return depot cannot be located', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create(['end_depot_id' => ($this->returnDepot)(null)->id]);
    $this->tour->update(['vehicle_id' => $vehicle->id]);

    $input = ($this->input)();

    expect($input->end)->toEqual($input->start);
});

it('makes the estimate stale when the return depot of the vehicle changes', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create();
    $this->tour->update(['vehicle_id' => $vehicle->id]);
    TomTomTours::fakeRoute([[9000, 900], [12000, 1200]]);
    app(RouteEstimates::class)->recompute($this->tour->fresh());
    Queue::fake();
    expect(TourRouteEstimate::where('tour_id', $this->tour->id)->value('stale_at'))->toBeNull();

    $vehicle->update(['end_depot_id' => ($this->returnDepot)()->id]);

    expect(TourRouteEstimate::where('tour_id', $this->tour->id)->value('stale_at'))->not->toBeNull()
        ->and(app(RouteEstimates::class)->upToDate($this->tour->fresh()))->toBeFalse();
    Queue::assertPushed(RecomputeRouteEstimateJob::class);
});
