<?php

use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Resources\Actions\SeedSystemResourceReferentials;
use App\Modules\Resources\Models\MeasurementUnit;
use App\Modules\Resources\Models\Qualification;

beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
});

function qualCall(object $test, string $method, string $url, array $body = [])
{
    return $test->actingAs($test->user, 'sanctum')->withHeaders($test->headers)->json($method, $url, $body);
}

it('seeds the tail lift and the six licences once, even when run twice', function (): void {
    $seed = app(SeedSystemResourceReferentials::class);
    $seed->execute($this->organization->id);
    $seed->execute($this->organization->id);

    $all = Qualification::where('organization_id', $this->organization->id)->get()->keyBy('code');
    $kg = MeasurementUnit::where('organization_id', $this->organization->id)->where('code', 'kg')->firstOrFail();

    expect($all->keys()->sort()->values()->all())->toBe(['license_b', 'license_be', 'license_c', 'license_c1', 'license_c1e', 'license_ce', 'tail_lift'])
        ->and($all['tail_lift']->name)->toBe('Hayon élévateur')
        ->and($all['tail_lift']->value_unit_id)->toBe($kg->id)
        ->and($all['license_ce']->kind->value)->toBe('skill')
        ->and($all['license_ce']->max_level)->toBeNull();
});

it('creates a qualification and lists it', function (): void {
    qualCall($this, 'POST', '/api/v1/qualifications', [
        'code' => 'adr', 'name' => 'ADR', 'kind' => 'skill', 'target' => 'person', 'maxLevel' => 3,
    ])->assertCreated()->assertJsonPath('data.maxLevel', 3);

    qualCall($this, 'GET', '/api/v1/qualifications?search=adr')->assertOk()->assertJsonCount(1, 'data');
});

it('refuses a skill for a vehicle or an equipment for a person', function (string $kind, string $target): void {
    qualCall($this, 'POST', '/api/v1/qualifications', [
        'code' => 'bad', 'name' => 'Bad', 'kind' => $kind, 'target' => $target,
    ])->assertUnprocessable()->assertJsonValidationErrors('target');
})->with([['skill', 'transport'], ['equipment', 'person']]);

it('refuses a duplicate code and a unit of another organization', function (): void {
    $other = Organization::factory()->create();
    app(SeedSystemResourceReferentials::class)->execute($other->id);
    $foreignUnit = MeasurementUnit::where('organization_id', $other->id)->firstOrFail();

    qualCall($this, 'POST', '/api/v1/qualifications', [
        'code' => 'tail_lift', 'name' => 'Dup', 'kind' => 'equipment', 'target' => 'transport',
    ])->assertUnprocessable()->assertJsonValidationErrors('code');
    qualCall($this, 'POST', '/api/v1/qualifications', [
        'code' => 'crane', 'name' => 'Grue', 'kind' => 'equipment', 'target' => 'transport', 'valueUnitId' => $foreignUnit->id,
    ])->assertUnprocessable()->assertJsonValidationErrors('valueUnitId');
});

it('renames a custom qualification and deletes it when unused', function (): void {
    $id = qualCall($this, 'POST', '/api/v1/qualifications', [
        'code' => 'forklift', 'name' => 'Chariot', 'kind' => 'skill', 'target' => 'person',
    ])->json('data.id');

    qualCall($this, 'PATCH', "/api/v1/qualifications/{$id}", ['name' => 'Chariot élévateur'])
        ->assertOk()->assertJsonPath('data.name', 'Chariot élévateur');
    qualCall($this, 'DELETE', "/api/v1/qualifications/{$id}")->assertNoContent();
});

it('renames a system qualification but refuses to delete it', function (): void {
    $lift = Qualification::where('organization_id', $this->organization->id)->where('code', 'tail_lift')->firstOrFail();

    qualCall($this, 'PATCH', "/api/v1/qualifications/{$lift->id}", ['name' => 'Hayon', 'status' => 'inactive'])
        ->assertOk()->assertJsonPath('data.name', 'Hayon')->assertJsonPath('data.status', 'inactive');
    qualCall($this, 'DELETE', "/api/v1/qualifications/{$lift->id}")->assertUnprocessable();
});

it('refuses to delete a granted qualification with a 409', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create();
    $id = qualCall($this, 'POST', '/api/v1/qualifications', [
        'code' => 'crane', 'name' => 'Grue', 'kind' => 'equipment', 'target' => 'transport',
    ])->json('data.id');
    qualCall($this, 'POST', "/api/v1/resources/vehicle/{$vehicle->id}/qualifications", ['qualificationId' => $id])->assertCreated();

    qualCall($this, 'DELETE', "/api/v1/qualifications/{$id}")
        ->assertStatus(409)->assertJsonPath('message', 'Cette aptitude est encore attribuée ou exigée.');
});

it('refuses to delete a unit used by a qualification with a 409', function (): void {
    $unitId = qualCall($this, 'POST', '/api/v1/measurement-units', [
        'code' => 'rolls', 'name' => 'Rolls', 'symbol' => 'rl', 'dimension' => 'count',
    ])->json('data.id');
    qualCall($this, 'POST', '/api/v1/qualifications', [
        'code' => 'reel', 'name' => 'Bobineuse', 'kind' => 'equipment', 'target' => 'transport', 'valueUnitId' => $unitId,
    ])->assertCreated();

    qualCall($this, 'DELETE', "/api/v1/measurement-units/{$unitId}")
        ->assertStatus(409)->assertJsonPath('message', 'Cette unité est encore utilisée par des aptitudes.');
});

it('hides a qualification of another organization', function (): void {
    $other = Organization::factory()->create();
    $foreign = Qualification::create([
        'organization_id' => $other->id, 'code' => 'x', 'name' => 'X', 'kind' => 'skill', 'target' => 'person', 'status' => 'active',
    ]);

    qualCall($this, 'GET', "/api/v1/qualifications/{$foreign->id}")->assertNotFound();
    qualCall($this, 'PATCH', "/api/v1/qualifications/{$foreign->id}", ['name' => 'Y'])->assertNotFound();
    qualCall($this, 'DELETE', "/api/v1/qualifications/{$foreign->id}")->assertNotFound();
});
