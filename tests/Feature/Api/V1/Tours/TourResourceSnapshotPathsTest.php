<?php

use App\Modules\Drivers\Models\Driver;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourResourceSnapshot;

/**
 * Ruling 10 : l'instantané se prend dès qu'une tournée entre pour la première
 * fois dans le statut de départ, quel que soit le chemin (changement de statut,
 * modification de la tournée). Jamais de doublon en repassant par ce statut.
 */
beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->vehicle = Vehicle::factory()->forOrganization($this->organization)->create();
    $this->driver = Driver::factory()->forOrganization($this->organization)->create();
    $this->tour = Tour::factory()->forOrganization($this->organization)->create([
        'vehicle_id' => $this->vehicle->id, 'driver_id' => $this->driver->id, 'status' => TourStatus::PLANNED,
    ]);
    $this->api = fn () => $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers);
    $this->roles = fn (): array => TourResourceSnapshot::where('tour_id', $this->tour->id)->orderBy('id')->pluck('role', 'resource_id')->all();
});

it('captures on POST tours/{tour}/status into the departed status', function (): void {
    ($this->api)()->postJson("/api/v1/tours/{$this->tour->id}/status", ['status' => 'in_progress'])->assertOk();

    expect(($this->roles)())->toEqual([$this->driver->id => 'driver', $this->vehicle->id => 'vehicle']);
});

it('captures on PATCH tours/{tour} into the departed status, at actualStartAt when given', function (): void {
    ($this->api)()->patchJson("/api/v1/tours/{$this->tour->id}", ['status' => 'in_progress', 'actualStartAt' => '2026-12-11T05:15:00+00:00'])->assertOk();

    expect(($this->roles)())->toEqual([$this->driver->id => 'driver', $this->vehicle->id => 'vehicle'])
        ->and(TourResourceSnapshot::where('tour_id', $this->tour->id)->first()->captured_at->toIso8601String())->toBe('2026-12-11T05:15:00+00:00');
});

it('captures nothing for a status other than the departed one', function (): void {
    ($this->api)()->patchJson("/api/v1/tours/{$this->tour->id}", ['status' => 'confirmed'])->assertOk();

    expect(($this->roles)())->toBe([]);
});

it('never duplicates nor rewrites the snapshot when the tour goes back and forth', function (): void {
    ($this->api)()->patchJson("/api/v1/tours/{$this->tour->id}", ['status' => 'in_progress'])->assertOk();
    $first = TourResourceSnapshot::where('tour_id', $this->tour->id)->orderBy('id')->pluck('id')->all();

    ($this->api)()->patchJson("/api/v1/tours/{$this->tour->id}", ['status' => 'planned'])->assertOk();
    ($this->api)()->postJson("/api/v1/tours/{$this->tour->id}/status", ['status' => 'in_progress'])->assertOk();

    expect(TourResourceSnapshot::where('tour_id', $this->tour->id)->orderBy('id')->pluck('id')->all())->toBe($first)->toHaveCount(2);
});

it('captures when a tour goes straight from planned to completed, once', function (): void {
    ($this->api)()->patchJson("/api/v1/tours/{$this->tour->id}", ['status' => 'completed'])->assertOk();

    expect(($this->roles)())->toEqual([$this->driver->id => 'driver', $this->vehicle->id => 'vehicle']);
});

it('captures nothing more when an in-progress tour completes', function (): void {
    ($this->api)()->patchJson("/api/v1/tours/{$this->tour->id}", ['status' => 'in_progress'])->assertOk();
    $first = TourResourceSnapshot::where('tour_id', $this->tour->id)->orderBy('id')->pluck('id')->all();

    ($this->api)()->patchJson("/api/v1/tours/{$this->tour->id}", ['status' => 'completed'])->assertOk();

    expect(TourResourceSnapshot::where('tour_id', $this->tour->id)->orderBy('id')->pluck('id')->all())->toBe($first)->toHaveCount(2);
});

it('captures when a tour is created directly in the departed status', function (): void {
    $driver = Driver::factory()->forOrganization($this->organization)->create();
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create();

    $id = ($this->api)()->postJson('/api/v1/tours', [
        'tourDate' => now()->toDateString(), 'agencyId' => $this->tour->agency_id, 'status' => 'in_progress',
        'driverId' => $driver->id, 'vehicleId' => $vehicle->id,
    ])->assertCreated()->json('data.id');

    expect(TourResourceSnapshot::where('tour_id', $id)->orderBy('id')->pluck('role', 'resource_id')->all())
        ->toEqual([$driver->id => 'driver', $vehicle->id => 'vehicle']);
});

it('captures nothing when a tour is created as a draft', function (): void {
    $id = ($this->api)()->postJson('/api/v1/tours', ['tourDate' => now()->toDateString(), 'agencyId' => $this->tour->agency_id, 'status' => 'draft'])
        ->assertCreated()->json('data.id');

    expect(TourResourceSnapshot::where('tour_id', $id)->exists())->toBeFalse();
});
