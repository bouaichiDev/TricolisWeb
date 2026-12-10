<?php

use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Planning\TomTom\VehicleParameters;
use App\Modules\Providers\Models\Provider;
use App\Modules\Types\Models\TypeItem;

beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $provider = Provider::factory()->forOrganization($this->organization)->create();
    $type = TypeItem::factory()->forOrganization($this->organization)->ofSystemType('vehicle')->create();
    $this->payload = [
        'providerId' => $provider->id,
        'vehicleTypeId' => $type->id,
        'code' => 'VEH-CHAR',
        'registrationNumber' => 'CC-456-DD',
        'payloadCapacity' => 3500,
        'volumeCapacity' => 22.5,
        'palletCapacity' => 8,
        'status' => 'active',
    ];
});

it('stores and returns the full characteristics of a vehicle', function (): void {
    $payload = [...$this->payload, 'licenseCategory' => 'C', 'grossWeightKg' => 19000, 'axleWeightKg' => 11500,
        'lengthM' => '9.50', 'widthM' => '2.55', 'heightM' => '3.80', 'floorLengthM' => '7.20', 'couplingType' => 'pin'];

    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)->postJson('/api/v1/vehicles', $payload)
        ->assertCreated()
        ->assertJsonPath('data.licenseCategory', 'C')
        ->assertJsonPath('data.grossWeightKg', 19000)
        ->assertJsonPath('data.axleWeightKg', 11500)
        ->assertJsonPath('data.lengthM', '9.50')
        ->assertJsonPath('data.widthM', '2.55')
        ->assertJsonPath('data.heightM', '3.80')
        ->assertJsonPath('data.floorLengthM', '7.20')
        ->assertJsonPath('data.couplingType', 'pin');
});

it('updates the characteristics of a vehicle', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create();

    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->patchJson("/api/v1/vehicles/{$vehicle->id}", ['grossWeightKg' => 7500, 'couplingType' => 'ball'])
        ->assertOk()
        ->assertJsonPath('data.grossWeightKg', 7500)
        ->assertJsonPath('data.couplingType', 'ball');
});

it('rejects an unknown licence category', function (): void {
    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->postJson('/api/v1/vehicles', [...$this->payload, 'licenseCategory' => 'Z'])
        ->assertStatus(422)->assertJsonValidationErrors('licenseCategory');
});

it('rejects an unknown coupling type and negative values', function (): void {
    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->postJson('/api/v1/vehicles', [...$this->payload, 'couplingType' => 'rope', 'grossWeightKg' => -1, 'heightM' => -2])
        ->assertStatus(422)->assertJsonValidationErrors(['couplingType', 'grossWeightKg', 'heightM']);
});

it('feeds TomTom with the weight and the dimensions', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create(['gross_weight_kg' => 19000, 'height_m' => '3.80']);

    expect(VehicleParameters::for($vehicle->fresh()))->toMatchArray(['vehicleWeight' => '19000', 'vehicleHeight' => '3.80']);
});

it('rejects values that exceed the column ranges with a 422', function (): void {
    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->postJson('/api/v1/vehicles', [...$this->payload, 'heightM' => 150, 'lengthM' => 1000, 'grossWeightKg' => 4294967296])
        ->assertStatus(422)->assertJsonValidationErrors(['heightM', 'lengthM', 'grossWeightKg']);

    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create();
    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->patchJson("/api/v1/vehicles/{$vehicle->id}", ['widthM' => 100])
        ->assertStatus(422)->assertJsonValidationErrors('widthM');
});

it('clears a characteristic when it is patched back to null', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->withCharacteristics()->create();

    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->patchJson("/api/v1/vehicles/{$vehicle->id}", ['heightM' => null, 'couplingType' => null])
        ->assertOk()->assertJsonPath('data.heightM', null)->assertJsonPath('data.couplingType', null);

    expect($vehicle->fresh()->height_m)->toBeNull()
        ->and($vehicle->fresh()->coupling_type)->toBeNull()
        ->and($vehicle->fresh()->gross_weight_kg)->toBe(19000);
});
