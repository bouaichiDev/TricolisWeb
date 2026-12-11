<?php

use App\Modules\Drivers\Models\Driver;
use App\Modules\Fleet\Actions\UpdateVehicleAction;
use App\Modules\Fleet\DTOs\UpdateVehicleData;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\ResourceCharacteristicVersion;
use App\Modules\Resources\Services\CharacteristicVersions;
use App\Modules\Resources\Support\BackfillCharacteristicVersions;
use App\Shared\Support\AuditContext;
use Carbon\Carbon;
use Database\Seeders\DemoProviderPortalSeeder;
use Tests\Support\ProviderPortal;

beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->api = fn () => $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers);
    $this->versions = fn (string $type, string $id) => ResourceCharacteristicVersion::where('resource_type', $type)
        ->where('resource_id', $id)->orderBy('valid_from')->orderBy('id')->get();
});

afterEach(fn () => Carbon::setTestNow());

it('writes a first version on create, then one per tracked change', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create(['payload_capacity' => 1000]);
    Carbon::setTestNow('2026-03-01 10:00:00');
    ($this->api)()->patchJson("/api/v1/vehicles/{$vehicle->id}", ['payloadCapacity' => 1500])->assertOk();

    $rows = ($this->versions)('vehicle', $vehicle->id);
    expect($rows)->toHaveCount(1)
        ->and((float) $rows[0]->characteristics['payload_capacity'])->toBe(1500.0)
        ->and($rows[0]->created_by)->toBe($this->user->id);

    Carbon::setTestNow('2026-03-02 10:00:00');
    ($this->api)()->patchJson("/api/v1/vehicles/{$vehicle->id}", ['payloadCapacity' => 1800])->assertOk();

    expect(($this->versions)('vehicle', $vehicle->id))->toHaveCount(2);
});

it('does not write a version for a code-only change or an equal decimal', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create(['payload_capacity' => 18]);
    ($this->api)()->patchJson("/api/v1/vehicles/{$vehicle->id}", ['payloadCapacity' => 19])->assertOk();
    ($this->api)()->patchJson("/api/v1/vehicles/{$vehicle->id}", ['code' => 'RENAMED-1'])->assertOk();
    ($this->api)()->patchJson("/api/v1/vehicles/{$vehicle->id}", ['payloadCapacity' => 19.0000])->assertOk();

    expect(($this->versions)('vehicle', $vehicle->id))->toHaveCount(1);
});

it('records a first version when a driver is created', function (): void {
    ($this->api)()->postJson('/api/v1/drivers', [
        'code' => 'DRV-VER', 'firstName' => 'Ali', 'lastName' => 'Ben', 'email' => 'ali.ver@example.test', 'status' => 'active',
    ])->assertCreated();
    $driver = Driver::where('code', 'DRV-VER')->firstOrFail();

    expect(($this->versions)('driver', $driver->id))->toHaveCount(1)
        ->and(($this->versions)('driver', $driver->id)[0]->characteristics['kind'])->toBe('driver');
});

it('returns the old payload for a date between two versions', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create(['payload_capacity' => 1000]);
    Carbon::setTestNow('2026-03-01 10:00:00');
    ($this->api)()->patchJson("/api/v1/vehicles/{$vehicle->id}", ['payloadCapacity' => 1500])->assertOk();
    Carbon::setTestNow('2026-03-10 10:00:00');
    ($this->api)()->patchJson("/api/v1/vehicles/{$vehicle->id}", ['payloadCapacity' => 2000])->assertOk();

    $service = app(CharacteristicVersions::class);
    $at = fn (string $date) => (float) $service->at(ResourceType::Vehicle, $this->organization->id, $vehicle->id, Carbon::parse($date))['payload_capacity'];

    expect($at('2026-03-05 00:00:00'))->toBe(1500.0)
        ->and($at('2026-03-10 10:00:00'))->toBe(2000.0)
        ->and($at('2026-04-01 00:00:00'))->toBe(2000.0);
});

it('returns the first version for a date before it, and null without any', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create();
    $bare = Vehicle::factory()->forOrganization($this->organization)->create();
    Carbon::setTestNow('2026-03-01 10:00:00');
    ($this->api)()->patchJson("/api/v1/vehicles/{$vehicle->id}", ['palletCapacity' => 9])->assertOk();

    $service = app(CharacteristicVersions::class);

    expect($service->at(ResourceType::Vehicle, $this->organization->id, $vehicle->id, Carbon::parse('2020-01-01'))['pallet_capacity'])->toBe(9)
        ->and($service->at(ResourceType::Vehicle, $this->organization->id, $bare->id, Carbon::parse('2026-03-05')))->toBeNull();
});

it('records trailer changes and person kind changes', function (): void {
    $trailer = Trailer::factory()->forOrganization($this->organization)->create(['pallet_capacity' => 20]);
    ($this->api)()->patchJson("/api/v1/trailers/{$trailer->id}", ['palletCapacity' => 33])->assertOk();
    $driver = Driver::factory()->forOrganization($this->organization)->create(['kind' => 'driver']);
    ($this->api)()->patchJson("/api/v1/drivers/{$driver->id}", ['kind' => 'helper'])->assertOk();

    expect(($this->versions)('trailer', $trailer->id))->toHaveCount(1)
        ->and(($this->versions)('trailer', $trailer->id)[0]->characteristics['pallet_capacity'])->toBe(33)
        ->and(($this->versions)('driver', $driver->id)[0]->characteristics['kind'])->toBe('helper');
});

it('backfills exactly one version per vehicle, trailer and person, idempotently', function (): void {
    Vehicle::factory()->forOrganization($this->organization)->count(2)->create();
    Trailer::factory()->forOrganization($this->organization)->count(2)->create();
    Driver::factory()->forOrganization($this->organization)->count(2)->create();
    ResourceCharacteristicVersion::query()->delete();

    (new BackfillCharacteristicVersions)();
    $count = ResourceCharacteristicVersion::count();
    (new BackfillCharacteristicVersions)();

    $expected = Vehicle::count() + Trailer::count() + Driver::count();
    expect($count)->toBe($expected)->and(ResourceCharacteristicVersion::count())->toBe($expected)
        ->and(ResourceCharacteristicVersion::whereNotNull('created_by')->count())->toBe(0)
        ->and(ResourceCharacteristicVersion::distinct()->count('resource_id'))->toBe($expected);
});

it('records a version when the provider portal updates a vehicle', function (): void {
    $this->seed(DemoProviderPortalSeeder::class);
    $alpha = ProviderPortal::provider('transports-alpha');
    $vehicle = Vehicle::factory()->forProvider($alpha)->create(['payload_capacity' => 1000]);

    $this->withHeaders(ProviderPortal::headers('admin@transports-alpha.test'))
        ->patchJson("/api/v1/provider/vehicles/{$vehicle->id}", ['payloadCapacity' => 1234])->assertOk();

    expect(($this->versions)('vehicle', $vehicle->id))->toHaveCount(1);
});

it('does not read versions across organizations', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create();
    ($this->api)()->patchJson("/api/v1/vehicles/{$vehicle->id}", ['palletCapacity' => 9])->assertOk();

    expect(app(CharacteristicVersions::class)->at(ResourceType::Vehicle, 'OTHERORG0000000000000000AA', $vehicle->id, now()))->toBeNull();
});

it('snapshots the locked row, not a stale model bound before the transaction', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create(['payload_capacity' => 1000, 'pallet_capacity' => 4]);
    $stale = Vehicle::findOrFail($vehicle->id);
    Vehicle::whereKey($vehicle->id)->update(['payload_capacity' => 2500]); // l’autre écriture, validée entre-temps

    $data = UpdateVehicleData::fromValidated(['palletCapacity' => 8]);
    app(UpdateVehicleAction::class)
        ->execute($stale, $data, new AuditContext($this->organization->id, $this->user, null));

    $version = ($this->versions)('vehicle', $vehicle->id)->last();
    expect((float) $version->characteristics['payload_capacity'])->toBe(2500.0)
        ->and($version->characteristics['pallet_capacity'])->toBe(8)
        ->and((float) Vehicle::find($vehicle->id)->payload_capacity)->toBe(2500.0);
});
