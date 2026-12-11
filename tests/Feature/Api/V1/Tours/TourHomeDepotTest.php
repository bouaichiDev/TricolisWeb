<?php

use App\Modules\Agencies\Models\Agency;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Providers\Models\Provider;

beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->agency = Agency::factory()->create(['organization_id' => $this->organization->id]);
    $this->provider = Provider::factory()->forOrganization($this->organization)->create();
    $this->create = fn (array $extra = []) => $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->postJson('/api/v1/tours', array_merge([
            'tourDate' => '2026-09-01', 'agencyId' => $this->agency->id, 'status' => 'draft', 'providerId' => $this->provider->id,
        ], $extra));
});

it('takes the depot of the vehicle when the tour has none', function (): void {
    $depot = Depot::factory()->create(['agency_id' => $this->agency->id]);
    $vehicle = Vehicle::factory()->forProvider($this->provider)->create(['start_depot_id' => $depot->id]);

    ($this->create)(['vehicleId' => $vehicle->id])->assertCreated()->assertJsonPath('data.depotId', $depot->id);
});

it('falls back to the depot of the driver', function (): void {
    $depot = Depot::factory()->create(['agency_id' => $this->agency->id]);
    $driver = Driver::factory()->forProvider($this->provider)->create(['start_depot_id' => $depot->id]);
    $vehicle = Vehicle::factory()->forProvider($this->provider)->create();

    ($this->create)(['vehicleId' => $vehicle->id, 'driverId' => $driver->id])->assertCreated()->assertJsonPath('data.depotId', $depot->id);
});

it('prefers the vehicle depot to the driver depot', function (): void {
    $fromVehicle = Depot::factory()->create(['agency_id' => $this->agency->id]);
    $fromDriver = Depot::factory()->create(['agency_id' => $this->agency->id]);
    $driver = Driver::factory()->forProvider($this->provider)->create(['start_depot_id' => $fromDriver->id]);
    $vehicle = Vehicle::factory()->forProvider($this->provider)->create(['start_depot_id' => $fromVehicle->id]);

    ($this->create)(['vehicleId' => $vehicle->id, 'driverId' => $driver->id])->assertCreated()->assertJsonPath('data.depotId', $fromVehicle->id);
});

it('lets an explicit depot win', function (): void {
    $explicit = Depot::factory()->create(['agency_id' => $this->agency->id]);
    $home = Depot::factory()->create(['agency_id' => $this->agency->id]);
    $vehicle = Vehicle::factory()->forProvider($this->provider)->create(['start_depot_id' => $home->id]);

    ($this->create)(['vehicleId' => $vehicle->id, 'depotId' => $explicit->id])->assertCreated()->assertJsonPath('data.depotId', $explicit->id);
});

it('silently ignores a home depot of another agency', function (): void {
    $other = Agency::factory()->create(['organization_id' => $this->organization->id]);
    $depot = Depot::factory()->create(['agency_id' => $other->id]);
    $vehicle = Vehicle::factory()->forProvider($this->provider)->create(['start_depot_id' => $depot->id]);

    ($this->create)(['vehicleId' => $vehicle->id])->assertCreated()->assertJsonPath('data.depotId', null);
});

it('keeps the depot empty when nothing is attached', function (): void {
    $vehicle = Vehicle::factory()->forProvider($this->provider)->create();

    ($this->create)(['vehicleId' => $vehicle->id])->assertCreated()->assertJsonPath('data.depotId', null);
});
