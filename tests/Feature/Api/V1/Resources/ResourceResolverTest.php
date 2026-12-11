<?php

use App\Modules\Drivers\Models\Driver;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Resources\Models\HandlingEquipment;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Services\ResourceResolver;
use Illuminate\Database\Eloquent\ModelNotFoundException;

beforeEach(function (): void {
    $this->seed();
    $this->organization = authOrganization();
    $this->other = Organization::factory()->create();
    $this->resolver = new ResourceResolver;
});

it('resolves a resource of the same organization', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create();
    $trailer = Trailer::factory()->forOrganization($this->organization)->create();
    $driver = Driver::factory()->forOrganization($this->organization)->create();
    $equipment = HandlingEquipment::factory()->forOrganization($this->organization)->create();

    expect($this->resolver->find(ResourceType::Vehicle, $vehicle->id, $this->organization->id)->is($vehicle))->toBeTrue()
        ->and($this->resolver->find(ResourceType::Trailer, $trailer->id, $this->organization->id)->is($trailer))->toBeTrue()
        ->and($this->resolver->find(ResourceType::Driver, $driver->id, $this->organization->id)->is($driver))->toBeTrue()
        ->and($this->resolver->find(ResourceType::HandlingEquipment, $equipment->id, $this->organization->id)->is($equipment))->toBeTrue();
});

it('throws a 404 for a resource of another organization', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->other)->create();
    $trailer = Trailer::factory()->forOrganization($this->other)->create();
    $driver = Driver::factory()->forOrganization($this->other)->create();

    foreach ([[ResourceType::Vehicle, $vehicle], [ResourceType::Trailer, $trailer], [ResourceType::Driver, $driver]] as [$type, $model]) {
        expect(fn () => $this->resolver->find($type, $model->id, $this->organization->id))
            ->toThrow(ModelNotFoundException::class);
    }
});

it('throws a 404 for an unknown id', function (): void {
    expect(fn () => $this->resolver->find(ResourceType::Vehicle, '01JZZZZZZZZZZZZZZZZZZZZZZZ', $this->organization->id))
        ->toThrow(ModelNotFoundException::class);
});

it('throws a 404 for handling equipment of another organization', function (): void {
    $equipment = HandlingEquipment::factory()->forOrganization($this->other)->create();

    expect(fn () => $this->resolver->find(ResourceType::HandlingEquipment, $equipment->id, $this->organization->id))
        ->toThrow(ModelNotFoundException::class);
});

it('tells transport resources from people', function (): void {
    expect(ResourceType::Driver->isTransport())->toBeFalse()
        ->and(ResourceType::Vehicle->isTransport())->toBeTrue()
        ->and(ResourceType::Trailer->isTransport())->toBeTrue()
        ->and(ResourceType::HandlingEquipment->isTransport())->toBeTrue()
        ->and(ResourceType::HandlingEquipment->value)->toBe('handling_equipment');
});
