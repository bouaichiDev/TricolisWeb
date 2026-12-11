<?php

use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Resources\Models\MeasurementUnit;
use App\Modules\Resources\Models\ResourceCapacity;
use App\Modules\Resources\Services\ResourceCapacities;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

// Lit la base : ce test unitaire a besoin du socle applicatif.
uses(TestCase::class, RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed();
    $this->organization = authOrganization();
    $this->unit = MeasurementUnit::create([
        'organization_id' => $this->organization->id, 'code' => 'rolls', 'name' => 'Rolls',
        'symbol' => 'rl', 'dimension' => 'count', 'is_system' => false, 'status' => 'active',
    ]);
});

it('returns a capacity only on its validity dates', function (): void {
    $trailer = Trailer::factory()->forOrganization($this->organization)->create();
    ResourceCapacity::create([
        'organization_id' => $this->organization->id, 'resource_type' => 'trailer', 'resource_id' => $trailer->id,
        'unit_id' => $this->unit->id, 'value' => '12', 'valid_from' => '2026-03-01', 'valid_to' => '2026-03-31',
    ]);

    $service = app(ResourceCapacities::class);

    expect($service->of($trailer, CarbonImmutable::parse('2026-03-15'))['rolls'])->toBe('12.0000')
        ->and($service->of($trailer, CarbonImmutable::parse('2026-04-01')))->not->toHaveKey('rolls');
});

it('reads the vehicle columns under the unit codes with four decimals', function (): void {
    $trailer = Trailer::factory()->forOrganization($this->organization)->create([
        'payload_capacity' => 12000.5, 'volume_capacity' => 39.5, 'pallet_capacity' => 33, 'floor_length_m' => 13.6,
    ]);

    expect(app(ResourceCapacities::class)->of($trailer, CarbonImmutable::parse('2026-03-15')))->toMatchArray([
        'kg' => '12000.5000', 'm3' => '39.5000', 'pallet' => '33.0000', 'floor_m' => '13.6000',
    ]);
});

it('skips a null column', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create(['floor_length_m' => null]);

    expect(app(ResourceCapacities::class)->of($vehicle, CarbonImmutable::parse('2026-03-15')))->not->toHaveKey('floor_m');
});
