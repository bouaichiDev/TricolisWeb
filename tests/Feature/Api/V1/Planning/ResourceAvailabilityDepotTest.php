<?php

use App\Modules\Agencies\Models\Agency;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Resources\Models\HandlingEquipment;
use Carbon\CarbonImmutable;
use Tests\Support\EligibilityFixtures as F;

beforeEach(function (): void {
    $this->seed();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    CarbonImmutable::setTestNow('2026-12-10 09:00:00');
    $this->depot = Depot::factory()->create(['agency_id' => Agency::factory()->create(['organization_id' => $this->organization->id])->id]);
    $this->other = Depot::factory()->create(['agency_id' => Agency::factory()->create(['organization_id' => $this->organization->id])->id]);
    $this->get = fn (array $query) => $this->actingAs(authUser(), 'sanctum')->withHeaders($this->headers)
        ->getJson('/api/v1/planning/resource-availability?'.http_build_query(['date' => '2026-12-15', ...$query]));
});

afterEach(fn () => CarbonImmutable::setTestNow());

it('keeps only the drivers and vehicles that start from the depot', function (): void {
    $here = F::person($this->organization);
    $here->forceFill(['start_depot_id' => $this->depot->id])->save();
    F::person($this->organization)->forceFill(['start_depot_id' => $this->other->id])->save();
    F::person($this->organization);
    $vehicle = F::vehicle($this->organization);
    $vehicle->forceFill(['start_depot_id' => $this->depot->id])->save();
    F::vehicle($this->organization);

    expect(collect(($this->get)(['type' => 'driver', 'depotId' => $this->depot->id])->assertOk()->json('data'))->pluck('resourceId')->all())->toBe([$here->id])
        ->and(collect(($this->get)(['type' => 'vehicle', 'depotId' => $this->depot->id])->assertOk()->json('data'))->pluck('resourceId')->all())->toBe([$vehicle->id]);
});

it('filters trailers on the start depot and handling equipment on its own depot', function (): void {
    $trailer = Trailer::factory()->forOrganization($this->organization)->create(['start_depot_id' => $this->depot->id]);
    Trailer::factory()->forOrganization($this->organization)->create(['start_depot_id' => $this->other->id]);
    $equipment = HandlingEquipment::factory()->create(['organization_id' => $this->organization->id, 'depot_id' => $this->depot->id]);
    HandlingEquipment::factory()->create(['organization_id' => $this->organization->id, 'depot_id' => $this->other->id]);

    expect(collect(($this->get)(['type' => 'trailer', 'depotId' => $this->depot->id])->assertOk()->json('data'))->pluck('resourceId')->all())->toBe([$trailer->id])
        ->and(collect(($this->get)(['type' => 'handling_equipment', 'depotId' => $this->depot->id])->assertOk()->json('data'))->pluck('resourceId')->all())->toBe([$equipment->id]);
});

it('lists everything without a depot filter', function (): void {
    $free = F::person($this->organization);
    $attached = F::person($this->organization);
    $attached->forceFill(['start_depot_id' => $this->depot->id])->save();

    expect(collect(($this->get)(['type' => 'driver'])->assertOk()->json('data'))->pluck('resourceId')->all())->toContain($free->id, $attached->id);
});

it('refuses a depot of another organization', function (): void {
    $foreign = Depot::factory()->create();

    ($this->get)(['type' => 'driver', 'depotId' => $foreign->id])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['depotId' => 'Ce dépôt n’appartient pas à l’organisation active.']);
});
