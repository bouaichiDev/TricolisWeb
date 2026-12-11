<?php

use App\Modules\Drivers\Models\Driver;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Resources\Models\HandlingEquipment;
use App\Modules\Tours\Enums\TourStopStatus;

require_once __DIR__.'/TourCostScenario.php';

beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->vehicle = Vehicle::factory()->forOrganization($this->organization)->create();
    $this->driver = Driver::factory()->forOrganization($this->organization)->create();
    $this->tour = costTour($this, [
        'vehicle_id' => $this->vehicle->id, 'driver_id' => $this->driver->id,
        'distance_meters' => 142000, 'working_time_minutes' => 480, 'tour_date' => '2026-03-15',
    ]);
    costOn($this, 'vehicle', $this->vehicle->id, 'per_km', '0.85');
    costOn($this, 'vehicle', $this->vehicle->id, 'per_day', '120');
    costOn($this, 'driver', $this->driver->id, 'per_hour', '25');
});

it('totals vehicle per-km and per-day and driver per-hour costs with exact lines', function (): void {
    estimate($this, $this->tour)->assertOk()
        ->assertJsonPath('data.total', '440.70')
        ->assertJsonPath('data.currency', $this->organization->currency_code)
        ->assertJsonPath('data.revenue', null)
        ->assertJsonPath('data.margin', null)
        ->assertJsonPath('data.warnings', [])
        ->assertJsonPath('data.lines', [
            ['resourceType' => 'driver', 'resourceId' => $this->driver->id, 'costType' => 'per_hour', 'quantity' => '8.00', 'rate' => '25.0000', 'amount' => '200.00'],
            ['resourceType' => 'vehicle', 'resourceId' => $this->vehicle->id, 'costType' => 'per_day', 'quantity' => '1.00', 'rate' => '120.0000', 'amount' => '120.00'],
            ['resourceType' => 'vehicle', 'resourceId' => $this->vehicle->id, 'costType' => 'per_km', 'quantity' => '142.00', 'rate' => '0.8500', 'amount' => '120.70'],
        ]);
});

it('computes revenue and a positive margin from distinct active services', function (): void {
    stopWithService($this, $this->tour, TourStopStatus::PENDING, '300.50');
    stopWithService($this, $this->tour, TourStopStatus::COMPLETED, '400.00');
    stopWithService($this, $this->tour, TourStopStatus::PENDING, '999.00', active: false);
    stopWithService($this, $this->tour, TourStopStatus::CANCELLED, '888.00');

    estimate($this, $this->tour)->assertOk()
        ->assertJsonPath('data.revenue', '700.50')->assertJsonPath('data.margin', '259.80');
});

it('gives a negative margin when cost exceeds revenue', function (): void {
    stopWithService($this, $this->tour, TourStopStatus::PENDING, '100.00');

    estimate($this, $this->tour)->assertOk()->assertJsonPath('data.margin', '-340.70');
});

it('applies the rate valid on the tour date when it changes on the 1st of the month', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create();
    costOn($this, 'vehicle', $vehicle->id, 'per_day', '100', null, '2026-03-31');
    costOn($this, 'vehicle', $vehicle->id, 'per_day', '110', '2026-04-01');
    $march = costTour($this, ['vehicle_id' => $vehicle->id, 'tour_date' => '2026-03-31']);
    $april = costTour($this, ['vehicle_id' => $vehicle->id, 'tour_date' => '2026-04-01']);

    estimate($this, $march)->assertJsonPath('data.total', '100.00');
    estimate($this, $april)->assertJsonPath('data.total', '110.00');
});

it('counts crew, trailers and handling equipment', function (): void {
    $crew = Driver::factory()->forOrganization($this->organization)->create();
    $trailer = Trailer::factory()->forOrganization($this->organization)->create();
    $equipment = HandlingEquipment::factory()->forOrganization($this->organization)->create();
    linkRow('tour_crew_members', ['tour_id' => $this->tour->id, 'driver_id' => $crew->id, 'role' => 'helper']);
    linkRow('tour_trailers', ['tour_id' => $this->tour->id, 'trailer_id' => $trailer->id, 'position' => 1]);
    linkRow('tour_handling_equipment', ['tour_id' => $this->tour->id, 'handling_equipment_id' => $equipment->id]);
    costOn($this, 'driver', $crew->id, 'per_tour', '40');
    costOn($this, 'trailer', $trailer->id, 'per_day', '30');
    costOn($this, 'handling_equipment', $equipment->id, 'per_tour', '15');

    $response = estimate($this, $this->tour)->assertOk()->assertJsonPath('data.total', '525.70');
    expect(collect($response->json('data.lines'))->pluck('resourceType')->all())
        ->toBe(['driver', 'driver', 'vehicle', 'vehicle', 'trailer', 'handling_equipment']);
});

it('counts per-stop quantity without cancelled and skipped stops', function (): void {
    costOn($this, 'vehicle', $this->vehicle->id, 'per_stop', '5');
    foreach ([TourStopStatus::PENDING, TourStopStatus::COMPLETED, TourStopStatus::CANCELLED, TourStopStatus::SKIPPED] as $status) {
        stopWithService($this, $this->tour, $status);
    }

    $line = collect(estimate($this, $this->tour)->json('data.lines'))->firstWhere('costType', 'per_stop');
    expect($line)->toMatchArray(['quantity' => '2.00', 'rate' => '5.0000', 'amount' => '10.00']);
});
