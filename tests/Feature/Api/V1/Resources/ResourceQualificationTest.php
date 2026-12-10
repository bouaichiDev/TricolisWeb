<?php

use App\Modules\Drivers\Models\Driver;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Resources\Actions\SeedSystemResourceReferentials;
use App\Modules\Resources\Models\Qualification;
use App\Modules\Resources\Models\ResourceQualification;

beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->vehicle = Vehicle::factory()->forOrganization($this->organization)->create();
    $this->driver = Driver::factory()->forOrganization($this->organization)->create();
});

function grantCall(object $test, string $method, string $url, array $body = [])
{
    return $test->actingAs($test->user, 'sanctum')->withHeaders($test->headers)->json($method, $url, $body);
}

function qualId(object $test, string $code): string
{
    return Qualification::where('organization_id', $test->organization->id)->where('code', $code)->firstOrFail()->id;
}

function levelledSkill(object $test): string
{
    return Qualification::create([
        'organization_id' => $test->organization->id, 'code' => 'adr', 'name' => 'ADR', 'kind' => 'skill',
        'target' => 'person', 'max_level' => 3, 'status' => 'active',
    ])->id;
}

it('grants the tail lift with a 750 kg lifting capacity to a vehicle', function (): void {
    grantCall($this, 'POST', "/api/v1/resources/vehicle/{$this->vehicle->id}/qualifications", [
        'qualificationId' => qualId($this, 'tail_lift'), 'value' => 750,
    ])->assertCreated()
        ->assertJsonPath('data.code', 'tail_lift')
        ->assertJsonPath('data.kind', 'equipment')
        ->assertJsonPath('data.value', '750.000')
        ->assertJsonPath('data.unit', 'kg')
        ->assertJsonPath('data.level', null);
});

it('lists the grants of a driver', function (): void {
    grantCall($this, 'POST', "/api/v1/resources/driver/{$this->driver->id}/qualifications", ['qualificationId' => qualId($this, 'license_c')])->assertCreated();
    grantCall($this, 'POST', "/api/v1/resources/driver/{$this->driver->id}/qualifications", ['qualificationId' => qualId($this, 'license_b')])->assertCreated();

    grantCall($this, 'GET', "/api/v1/resources/driver/{$this->driver->id}/qualifications")
        ->assertOk()->assertJsonCount(2, 'data');
});

it('refuses a qualification that targets another resource type', function (string $type, string $code): void {
    $id = $type === 'driver' ? $this->driver->id : $this->vehicle->id;

    grantCall($this, 'POST', "/api/v1/resources/{$type}/{$id}/qualifications", ['qualificationId' => qualId($this, $code)])
        ->assertUnprocessable()
        ->assertJsonPath('errors.qualificationId.0', 'Cette aptitude ne s’applique pas à ce type de ressource.');
})->with([['driver', 'tail_lift'], ['vehicle', 'license_b']]);

it('requires a level between 1 and the maximum, and forbids one otherwise', function (): void {
    $url = "/api/v1/resources/driver/{$this->driver->id}/qualifications";
    $adr = levelledSkill($this);

    grantCall($this, 'POST', $url, ['qualificationId' => $adr])->assertUnprocessable()->assertJsonValidationErrors('level');
    grantCall($this, 'POST', $url, ['qualificationId' => $adr, 'level' => 4])->assertUnprocessable()->assertJsonValidationErrors('level');
    grantCall($this, 'POST', $url, ['qualificationId' => qualId($this, 'license_b'), 'level' => 1])->assertUnprocessable()->assertJsonValidationErrors('level');
    grantCall($this, 'POST', $url, ['qualificationId' => $adr, 'level' => 3])->assertCreated()->assertJsonPath('data.level', 3);
});

it('requires a value when the qualification has a unit', function (): void {
    grantCall($this, 'POST', "/api/v1/resources/vehicle/{$this->vehicle->id}/qualifications", ['qualificationId' => qualId($this, 'tail_lift')])
        ->assertUnprocessable()->assertJsonValidationErrors('value');
});

it('refuses an end date before the start date and overlapping periods', function (): void {
    $url = "/api/v1/resources/driver/{$this->driver->id}/qualifications";
    $b = qualId($this, 'license_b');

    grantCall($this, 'POST', $url, ['qualificationId' => $b, 'validFrom' => '2026-05-01', 'validTo' => '2026-04-01'])
        ->assertUnprocessable()->assertJsonValidationErrors('validTo');
    grantCall($this, 'POST', $url, ['qualificationId' => $b, 'validFrom' => '2026-01-01', 'validTo' => '2026-06-30'])->assertCreated();
    grantCall($this, 'POST', $url, ['qualificationId' => $b, 'validFrom' => '2026-06-30'])
        ->assertUnprocessable()->assertJsonValidationErrors('validFrom');
    grantCall($this, 'POST', $url, ['qualificationId' => $b, 'validFrom' => '2026-07-01'])->assertCreated();
});

it('updates and revokes a grant', function (): void {
    $id = grantCall($this, 'POST', "/api/v1/resources/vehicle/{$this->vehicle->id}/qualifications", [
        'qualificationId' => qualId($this, 'tail_lift'), 'value' => 500,
    ])->json('data.id');

    grantCall($this, 'PATCH', "/api/v1/resource-qualifications/{$id}", ['value' => 750, 'validTo' => '2027-01-01'])
        ->assertOk()->assertJsonPath('data.value', '750.000')->assertJsonPath('data.validTo', '2027-01-01');
    grantCall($this, 'PATCH', "/api/v1/resource-qualifications/{$id}", ['value' => null])
        ->assertUnprocessable()->assertJsonValidationErrors('value');
    grantCall($this, 'DELETE', "/api/v1/resource-qualifications/{$id}")->assertNoContent();

    expect(ResourceQualification::count())->toBe(0);
});

it('returns 404 for a resource of another organization and 422 for a foreign qualification', function (): void {
    $other = Organization::factory()->create();
    app(SeedSystemResourceReferentials::class)->execute($other->id);
    $foreignVehicle = Vehicle::factory()->forOrganization($other)->create();
    $foreignQual = Qualification::where('organization_id', $other->id)->where('code', 'tail_lift')->firstOrFail();

    grantCall($this, 'GET', "/api/v1/resources/vehicle/{$foreignVehicle->id}/qualifications")->assertNotFound();
    grantCall($this, 'POST', "/api/v1/resources/vehicle/{$foreignVehicle->id}/qualifications", ['qualificationId' => qualId($this, 'tail_lift'), 'value' => 1])->assertNotFound();
    grantCall($this, 'POST', "/api/v1/resources/vehicle/{$this->vehicle->id}/qualifications", ['qualificationId' => $foreignQual->id, 'value' => 1])
        ->assertUnprocessable()->assertJsonValidationErrors('qualificationId');

    $grant = ResourceQualification::create([
        'organization_id' => $other->id, 'resource_type' => 'vehicle', 'resource_id' => $foreignVehicle->id,
        'qualification_id' => $foreignQual->id, 'value' => '1.000',
    ]);
    grantCall($this, 'PATCH', "/api/v1/resource-qualifications/{$grant->id}", ['value' => 2])->assertNotFound();
    grantCall($this, 'DELETE', "/api/v1/resource-qualifications/{$grant->id}")->assertNotFound();
});
