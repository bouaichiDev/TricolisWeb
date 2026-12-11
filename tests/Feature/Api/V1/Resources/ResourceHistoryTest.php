<?php

use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Resources\Models\HandlingEquipment;
use App\Modules\Resources\Models\MeasurementUnit;
use App\Modules\Resources\Models\Qualification;
use Carbon\Carbon;

beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->organization->update(['timezone' => 'Europe/Paris']); // UTC+1 en hiver
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->api = fn ($user = null) => $this->actingAs($user ?? $this->user, 'sanctum')->withHeaders($this->headers);
    $this->vehicle = Vehicle::factory()->forOrganization($this->organization)->create(['pallet_capacity' => 10]);
    $this->url = "/api/v1/resources/vehicle/{$this->vehicle->id}/history";
});

afterEach(fn () => Carbon::setTestNow());

/** Véhicule passé de 18 à 20 palettes le 15 décembre ; hayon attribué jusqu’au 31 décembre. */
function historyScenario(object $t): void
{
    Carbon::setTestNow('2026-12-01 09:00:00');
    ($t->api)()->patchJson("/api/v1/vehicles/{$t->vehicle->id}", ['palletCapacity' => 18])->assertOk();
    Carbon::setTestNow('2026-12-15 09:00:00');
    ($t->api)()->patchJson("/api/v1/vehicles/{$t->vehicle->id}", ['palletCapacity' => 20])->assertOk();
    $lift = Qualification::where('organization_id', $t->organization->id)->where('code', 'tail_lift')->firstOrFail();
    ($t->api)()->postJson("/api/v1/resources/vehicle/{$t->vehicle->id}/qualifications", [
        'qualificationId' => $lift->id, 'value' => 750, 'validTo' => '2026-12-31',
    ])->assertCreated();
    Carbon::setTestNow();
}

function historyUser(object $t, array $codes)
{
    $m = OrganizationUser::factory()->forOrganization($t->organization)->create(['is_owner' => false]);
    $role = organizationRole($t->organization, 'h_'.count($codes).'_'.mt_rand());
    givePermissions($role, $codes);
    giveRoles($t->organization->id, $m->user_id, [$role]);

    return $m->user;
}

it('reads a vehicle before and after its capacity change', function (): void {
    historyScenario($this);

    ($this->api)()->getJson("{$this->url}?at=2026-12-10")->assertOk()
        ->assertJsonPath('data.versioned', true)
        ->assertJsonPath('data.capacities.pallet', '18.0000')
        ->assertJsonPath('data.characteristics.palletCapacity', 18)
        ->assertJsonCount(1, 'data.qualifications')
        ->assertJsonPath('data.qualifications.0.code', 'tail_lift')
        ->assertJsonPath('data.qualifications.0.validTo', '2026-12-31');

    ($this->api)()->getJson("{$this->url}?at=2027-01-05")->assertOk()
        ->assertJsonPath('data.capacities.pallet', '20.0000')
        ->assertJsonCount(0, 'data.qualifications');
});

it('adds the dated capacity rows valid on the date to the versioned columns', function (): void {
    historyScenario($this);
    $unit = MeasurementUnit::where('organization_id', $this->organization->id)->where('code', 'hour')->firstOrFail();
    ($this->api)()->postJson("/api/v1/resources/vehicle/{$this->vehicle->id}/capacities", [
        'unitId' => $unit->id, 'value' => 9, 'validFrom' => '2027-01-01',
    ])->assertCreated();

    ($this->api)()->getJson("{$this->url}?at=2026-12-20")
        ->assertJsonPath('data.capacities.pallet', '20.0000')->assertJsonMissingPath('data.capacities.hour');
    ($this->api)()->getJson("{$this->url}?at=2027-01-05")->assertJsonPath('data.capacities.hour', '9.0000');
});

it('reads a date alone as the end of that day and a datetime as that local instant', function (): void {
    historyScenario($this); // version à 20 palettes le 15/12 à 09:00 UTC = 10:00 à Paris

    $pallet = fn (string $at) => ($this->api)()->getJson("{$this->url}?at={$at}")->assertOk()->json('data.capacities.pallet');

    expect($pallet('2026-12-15'))->toBe('20.0000')
        ->and($pallet('2026-12-15T09:59'))->toBe('18.0000')
        ->and($pallet('2026-12-15T10:00'))->toBe('20.0000');
    ($this->api)()->getJson("{$this->url}?at=2026-12-15T10:00")
        ->assertJsonPath('data.at', '2026-12-15T10:00:00+01:00');
    ($this->api)()->getJson("{$this->url}?at=2026-12-15")
        ->assertJsonPath('data.at', '2026-12-15T23:59:59+01:00');
});

it('refuses a missing or malformed at', function (string $query): void {
    ($this->api)()->getJson($this->url.$query)->assertUnprocessable()->assertJsonValidationErrors('at');
})->with(['', '?at=', '?at=demain', '?at=2026-13-45', '?at=2026-12-10 10:00', '?at=2026-12-10T25:00']);

it('returns the costs only with the costs permission', function (): void {
    ($this->api)()->postJson("/api/v1/resources/vehicle/{$this->vehicle->id}/costs", ['costType' => 'per_km', 'amount' => 0.85])->assertCreated();

    ($this->api)(historyUser($this, ['vehicles.view']))->getJson("{$this->url}?at=2026-12-10")
        ->assertOk()->assertJsonCount(0, 'data.costs');
    ($this->api)(historyUser($this, ['vehicles.view', 'resources.costs.view']))->getJson("{$this->url}?at=2026-12-10")
        ->assertOk()->assertJsonCount(1, 'data.costs')->assertJsonPath('data.costs.0.costType', 'per_km');
});

it('requires the view permission of the resource type', function (): void {
    ($this->api)(historyUser($this, ['drivers.view']))->getJson("{$this->url}?at=2026-12-10")->assertForbidden();
    ($this->api)(historyUser($this, ['vehicles.view']))->getJson("{$this->url}?at=2026-12-10")->assertOk();
});

it('returns the work slots valid on the date', function (): void {
    ($this->api)()->putJson("/api/v1/resources/vehicle/{$this->vehicle->id}/work-schedule", [
        'validFrom' => '2026-12-01', 'validTo' => '2026-12-31',
        'slots' => [['weekday' => 1, 'startsAt' => '07:00', 'endsAt' => '12:00']],
    ])->assertOk();

    ($this->api)()->getJson("{$this->url}?at=2026-12-10")->assertJsonCount(1, 'data.workSlots')
        ->assertJsonPath('data.workSlots.0.slots.0.startsAt', '07:00');
    ($this->api)()->getJson("{$this->url}?at=2027-01-10")->assertJsonCount(0, 'data.workSlots');
});

it('serves handling equipment with its current columns and versioned false', function (): void {
    $equipment = HandlingEquipment::factory()->forOrganization($this->organization)->create();

    ($this->api)()->getJson("/api/v1/resources/handling_equipment/{$equipment->id}/history?at=2026-12-10")
        ->assertOk()->assertJsonPath('data.versioned', false)->assertJsonPath('data.characteristics.code', $equipment->code);
});

it('falls back to the current columns when a resource has no version', function (): void {
    ($this->api)()->getJson("{$this->url}?at=2026-12-10")->assertOk()
        ->assertJsonPath('data.versioned', false)
        ->assertJsonPath('data.capacities.pallet', '10.0000');
});

it('returns 404 for a resource of another organization and an unknown type', function (): void {
    $other = Organization::factory()->create();
    $foreign = Trailer::factory()->forOrganization($other)->create();

    ($this->api)()->getJson("/api/v1/resources/trailer/{$foreign->id}/history?at=2026-12-10")->assertNotFound();
    ($this->api)()->getJson("/api/v1/resources/spaceship/{$this->vehicle->id}/history?at=2026-12-10")->assertNotFound();
});
