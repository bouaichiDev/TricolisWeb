<?php

use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Resources\Models\HandlingEquipment;
use Carbon\Carbon;

/** `versions` et `beforeFirstVersion` : de quoi dessiner la frise des versions. */
beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->organization->update(['timezone' => 'Europe/Paris']);
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->api = fn () => $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers);
    $this->vehicle = Vehicle::factory()->forOrganization($this->organization)->create(['pallet_capacity' => 10]);
    $this->url = "/api/v1/resources/vehicle/{$this->vehicle->id}/history";
});

afterEach(fn () => Carbon::setTestNow());

it('lists the versions ascending in the organization timezone', function (): void {
    Carbon::setTestNow('2026-12-01 09:00:00');
    ($this->api)()->patchJson("/api/v1/vehicles/{$this->vehicle->id}", ['palletCapacity' => 18])->assertOk();
    Carbon::setTestNow('2026-12-15 09:00:00');
    ($this->api)()->patchJson("/api/v1/vehicles/{$this->vehicle->id}", ['palletCapacity' => 20])->assertOk();
    Carbon::setTestNow();

    $response = ($this->api)()->getJson("{$this->url}?at=2026-12-20")->assertOk()->assertJsonCount(2, 'data.versions');

    expect($response->json('data.versions.0.validFrom'))->toBe('2026-12-01T10:00:00+01:00')
        ->and($response->json('data.versions.1.validFrom'))->toBe('2026-12-15T10:00:00+01:00')
        ->and($response->json('data.beforeFirstVersion'))->toBeFalse();
});

it('flags a date before the first version', function (): void {
    Carbon::setTestNow('2026-12-01 09:00:00');
    ($this->api)()->patchJson("/api/v1/vehicles/{$this->vehicle->id}", ['palletCapacity' => 18])->assertOk();
    Carbon::setTestNow();

    ($this->api)()->getJson("{$this->url}?at=2026-11-30")->assertOk()->assertJsonPath('data.beforeFirstVersion', true);
    ($this->api)()->getJson("{$this->url}?at=2026-12-01T09:00")->assertOk()->assertJsonPath('data.beforeFirstVersion', true);
    ($this->api)()->getJson("{$this->url}?at=2026-12-01T10:00")->assertOk()->assertJsonPath('data.beforeFirstVersion', false);
});

it('has no versions and no before-first flag without history', function (): void {
    ($this->api)()->getJson("{$this->url}?at=2020-01-01")->assertOk()
        ->assertJsonPath('data.versions', [])->assertJsonPath('data.beforeFirstVersion', false);

    $equipment = HandlingEquipment::factory()->forOrganization($this->organization)->create();
    ($this->api)()->getJson("/api/v1/resources/handling_equipment/{$equipment->id}/history?at=2020-01-01")->assertOk()
        ->assertJsonPath('data.versions', [])->assertJsonPath('data.beforeFirstVersion', false);
});
