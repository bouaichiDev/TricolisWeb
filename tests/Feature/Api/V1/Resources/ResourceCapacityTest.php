<?php

use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Resources\Actions\SeedSystemResourceReferentials;
use App\Modules\Resources\Models\MeasurementUnit;
use App\Modules\Resources\Models\ResourceCapacity;

beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->trailer = Trailer::factory()->forOrganization($this->organization)->create();
});

function createRollsUnit(object $test): string
{
    return $test->actingAs($test->user, 'sanctum')->withHeaders($test->headers)
        ->postJson('/api/v1/measurement-units', [
            'code' => 'rolls', 'name' => 'Rolls', 'symbol' => 'rl', 'dimension' => 'count',
        ])->assertCreated()->json('data.id');
}

it('seeds the five system units and stays idempotent', function (): void {
    $seed = app(SeedSystemResourceReferentials::class);
    $seed->execute($this->organization->id);
    $seed->execute($this->organization->id);

    $units = MeasurementUnit::where('organization_id', $this->organization->id)->where('is_system', true);

    expect($units->pluck('code')->sort()->values()->all())->toBe(['floor_m', 'hour', 'kg', 'm3', 'pallet']);
});

it('creates a unit then sets a capacity on a trailer', function (): void {
    $unitId = createRollsUnit($this);

    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->postJson("/api/v1/resources/trailer/{$this->trailer->id}/capacities", [
            'unitId' => $unitId, 'value' => 12,
        ])->assertCreated()->assertJsonPath('data.value', '12.0000');

    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->getJson("/api/v1/resources/trailer/{$this->trailer->id}/capacities")
        ->assertOk()->assertJsonCount(1, 'data');
});

it('refuses a capacity in a unit stored on the vehicle sheet', function (string $type, string $code): void {
    $resource = $type === 'vehicle'
        ? Vehicle::factory()->forOrganization($this->organization)->create()
        : $this->trailer;
    $unit = MeasurementUnit::where('organization_id', $this->organization->id)->where('code', $code)->firstOrFail();

    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->postJson("/api/v1/resources/{$type}/{$resource->id}/capacities", ['unitId' => $unit->id, 'value' => 5])
        ->assertUnprocessable()
        ->assertJsonPath('errors.unitId.0', 'Cette capacité se règle sur la fiche du véhicule.');
})->with([['vehicle', 'kg'], ['trailer', 'm3'], ['vehicle', 'pallet'], ['trailer', 'floor_m']]);

it('refuses overlapping periods for the same resource and unit', function (): void {
    $unitId = createRollsUnit($this);
    $url = "/api/v1/resources/trailer/{$this->trailer->id}/capacities";
    $call = fn (array $body) => $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)->postJson($url, $body);

    $call(['unitId' => $unitId, 'value' => 1, 'validFrom' => '2026-01-01', 'validTo' => '2026-06-30'])->assertCreated();
    $call(['unitId' => $unitId, 'value' => 2, 'validFrom' => '2026-06-30'])->assertUnprocessable();
    $call(['unitId' => $unitId, 'value' => 2, 'validFrom' => '2026-07-01'])->assertCreated();
});

it('updates and removes a capacity', function (): void {
    $unitId = createRollsUnit($this);
    $id = $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->postJson("/api/v1/resources/trailer/{$this->trailer->id}/capacities", ['unitId' => $unitId, 'value' => 3])
        ->json('data.id');

    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->patchJson("/api/v1/resource-capacities/{$id}", ['value' => 4.5])
        ->assertOk()->assertJsonPath('data.value', '4.5000');
    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->deleteJson("/api/v1/resource-capacities/{$id}")->assertNoContent();

    expect(ResourceCapacity::count())->toBe(0);
});

it('refuses to update or delete a system unit', function (): void {
    $kg = MeasurementUnit::where('organization_id', $this->organization->id)->where('code', 'kg')->firstOrFail();

    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->deleteJson("/api/v1/measurement-units/{$kg->id}")->assertUnprocessable();
    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->patchJson("/api/v1/measurement-units/{$kg->id}", ['name' => 'Kilos'])->assertUnprocessable();
});

it('refuses to delete a unit still in use with a 409', function (): void {
    $unitId = createRollsUnit($this);
    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->postJson("/api/v1/resources/trailer/{$this->trailer->id}/capacities", ['unitId' => $unitId, 'value' => 3])
        ->assertCreated();

    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->deleteJson("/api/v1/measurement-units/{$unitId}")
        ->assertStatus(409)->assertJsonPath('message', 'Cette unité est encore utilisée par des capacités.');
});

it('deletes an unused custom unit', function (): void {
    $unitId = createRollsUnit($this);

    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->deleteJson("/api/v1/measurement-units/{$unitId}")->assertNoContent();
});

it('hides resources and capacities of another organization', function (): void {
    $other = Organization::factory()->create();
    $foreign = Trailer::factory()->forOrganization($other)->create();
    $unitId = createRollsUnit($this);

    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->getJson("/api/v1/resources/trailer/{$foreign->id}/capacities")->assertNotFound();
    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->postJson("/api/v1/resources/trailer/{$foreign->id}/capacities", ['unitId' => $unitId, 'value' => 1])->assertNotFound();
    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->getJson("/api/v1/resources/spaceship/{$this->trailer->id}/capacities")->assertNotFound();

    app(SeedSystemResourceReferentials::class)->execute($other->id);
    $foreignUnit = MeasurementUnit::where('organization_id', $other->id)->firstOrFail();
    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->postJson("/api/v1/resources/trailer/{$this->trailer->id}/capacities", ['unitId' => $foreignUnit->id, 'value' => 1])
        ->assertUnprocessable();

    $capacity = ResourceCapacity::create([
        'organization_id' => $other->id, 'resource_type' => 'trailer', 'resource_id' => $foreign->id,
        'unit_id' => $foreignUnit->id, 'value' => '1.0000',
    ]);
    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->patchJson("/api/v1/resource-capacities/{$capacity->id}", ['value' => 2])->assertNotFound();
    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->deleteJson("/api/v1/resource-capacities/{$capacity->id}")->assertNotFound();
});
