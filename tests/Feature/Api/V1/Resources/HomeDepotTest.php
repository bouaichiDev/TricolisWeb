<?php

use App\Modules\Agencies\Models\Agency;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Resources\Models\HandlingEquipment;

beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->agency = Agency::where('organization_id', $this->organization->id)->firstOrFail();
    $this->north = Depot::factory()->forAgency($this->agency)->create(['code' => 'north', 'name' => 'Nord']);
    $this->south = Depot::factory()->forAgency($this->agency)->create(['code' => 'south', 'name' => 'Sud']);
    $this->api = fn () => $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers);
});

it('gives a vehicle different start and end depots', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create();

    ($this->api)()->patchJson("/api/v1/vehicles/{$vehicle->id}", [
        'startDepotId' => $this->north->id, 'endDepotId' => $this->south->id,
    ])->assertOk()
        ->assertJsonPath('data.startDepotId', $this->north->id)
        ->assertJsonPath('data.endDepotId', $this->south->id)
        ->assertJsonPath('data.startDepot', ['id' => $this->north->id, 'code' => 'north', 'name' => 'Nord'])
        ->assertJsonPath('data.endDepot.code', 'south');

    ($this->api)()->getJson('/api/v1/vehicles?search='.$vehicle->code)->assertOk()
        ->assertJsonPath('data.0.startDepot.name', 'Nord');

    $this->assertDatabaseHas('audit_logs', ['action' => 'vehicle.updated']);
});

it('keeps a null end depot as return to start and accepts an equal one', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create();

    ($this->api)()->patchJson("/api/v1/vehicles/{$vehicle->id}", ['startDepotId' => $this->north->id])
        ->assertOk()->assertJsonPath('data.endDepotId', null)->assertJsonPath('data.endDepot', null);

    ($this->api)()->patchJson("/api/v1/vehicles/{$vehicle->id}", ['endDepotId' => $this->north->id])
        ->assertOk()->assertJsonPath('data.endDepotId', $this->north->id);
});

it('creates a driver with a home depot', function (): void {
    ($this->api)()->postJson('/api/v1/drivers', [
        'code' => 'DRV-DEP', 'firstName' => 'Karim', 'lastName' => 'Alaoui',
        'email' => 'karim.depot@example.test', 'status' => 'active', 'startDepotId' => $this->north->id,
    ])->assertCreated()->assertJsonPath('data.startDepot.code', 'north');

    $this->assertDatabaseHas('drivers', ['code' => 'DRV-DEP', 'start_depot_id' => $this->north->id]);
});

it('gives a trailer a depot on update', function (): void {
    $trailer = Trailer::factory()->forOrganization($this->organization)->create();

    ($this->api)()->patchJson("/api/v1/trailers/{$trailer->id}", ['startDepotId' => $this->south->id])
        ->assertOk()->assertJsonPath('data.startDepot.code', 'south');
});

it('refuses a depot of another organization on the right field', function (string $resource, string $field): void {
    $foreign = Depot::factory()->forAgency(Agency::factory()->create())->create();
    $model = match ($resource) {
        'vehicles' => Vehicle::factory()->forOrganization($this->organization)->create(),
        'trailers' => Trailer::factory()->forOrganization($this->organization)->create(),
        'drivers' => Driver::factory()->forOrganization($this->organization)->create(),
    };

    ($this->api)()->patchJson("/api/v1/{$resource}/{$model->id}", [$field => $foreign->id])
        ->assertUnprocessable()
        ->assertJsonValidationErrors([$field => 'Ce dépôt n’appartient pas à l’organisation active.']);
})->with([
    ['vehicles', 'startDepotId'], ['vehicles', 'endDepotId'], ['trailers', 'startDepotId'], ['drivers', 'endDepotId'],
]);

it('refuses to delete a depot that is a home depot', function (): void {
    // Un véhicule dont départ et retour sont ce dépôt ne compte qu'une fois.
    Vehicle::factory()->forOrganization($this->organization)->create([
        'start_depot_id' => $this->north->id, 'end_depot_id' => $this->north->id,
    ]);
    Trailer::factory()->forOrganization($this->organization)->create(['end_depot_id' => $this->north->id]);

    ($this->api)()->deleteJson("/api/v1/agencies/{$this->agency->id}/depots/{$this->north->id}")
        ->assertStatus(409)
        ->assertJsonPath('message', 'Ce dépôt est le dépôt de rattachement de 2 ressource(s).');

    $this->assertDatabaseHas('depots', ['id' => $this->north->id]);
});

it('refuses to delete the depot of a piece of handling equipment', function (): void {
    HandlingEquipment::factory()->forOrganization($this->organization)->create(['depot_id' => $this->north->id]);

    ($this->api)()->deleteJson("/api/v1/agencies/{$this->agency->id}/depots/{$this->north->id}")
        ->assertStatus(409)
        ->assertJsonPath('message', 'Ce dépôt est le dépôt de rattachement de 1 ressource(s).');

    $this->assertDatabaseHas('depots', ['id' => $this->north->id]);
});

it('still deletes a depot nobody is attached to', function (): void {
    ($this->api)()->deleteJson("/api/v1/agencies/{$this->agency->id}/depots/{$this->south->id}")->assertNoContent();
});
