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
