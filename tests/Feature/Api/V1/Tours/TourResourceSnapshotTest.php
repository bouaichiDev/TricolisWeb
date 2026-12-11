<?php

use App\Modules\Drivers\Models\Driver;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Resources\Models\HandlingEquipment;
use App\Modules\Resources\Models\ResourceCost;
use App\Modules\Tours\Actions\DepartTour;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourResourceSnapshot;
use App\Shared\Support\AuditContext;
use Carbon\CarbonImmutable;

require_once __DIR__.'/TourCostScenario.php';

/**
 * Instantané des ressources au départ : figé au premier départ, il nourrit la
 * fiche et le coût estimé de la tournée partie ; sans lui, données courantes.
 */
beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->vehicle = Vehicle::factory()->forOrganization($this->organization)->create(['payload_capacity' => 1000, 'volume_capacity' => 20, 'pallet_capacity' => 10]);
    $this->trailer = Trailer::factory()->forOrganization($this->organization)->create(['payload_capacity' => 500, 'volume_capacity' => 10, 'pallet_capacity' => 6]);
    $this->driver = Driver::factory()->forOrganization($this->organization)->create();
    $this->helper = Driver::factory()->forOrganization($this->organization)->create();
    $this->equipment = HandlingEquipment::factory()->forOrganization($this->organization)->create();
    $this->tour = costTour($this, [
        'vehicle_id' => $this->vehicle->id, 'driver_id' => $this->driver->id, 'status' => TourStatus::PLANNED,
        'distance_meters' => 142000, 'working_time_minutes' => 480, 'tour_date' => '2026-03-15',
    ]);
    // Le chauffeur principal figure aussi dans l'équipage : il garde le rôle `driver`.
    linkRow('tour_crew_members', ['tour_id' => $this->tour->id, 'driver_id' => $this->driver->id, 'role' => 'driver']);
    linkRow('tour_crew_members', ['tour_id' => $this->tour->id, 'driver_id' => $this->helper->id, 'role' => 'helper']);
    linkRow('tour_trailers', ['tour_id' => $this->tour->id, 'trailer_id' => $this->trailer->id, 'position' => 1]);
    linkRow('tour_handling_equipment', ['tour_id' => $this->tour->id, 'handling_equipment_id' => $this->equipment->id]);
    costOn($this, 'vehicle', $this->vehicle->id, 'per_km', '0.85');
    $this->departTour = fn (string $at = '2026-03-15T06:30:00+00:00'): Tour => app(DepartTour::class)->execute(
        $this->tour, 'loaded', false, null, CarbonImmutable::parse($at), new AuditContext($this->organization->id), 'in_progress');
    $this->detail = fn (?object $as = null) => $this->actingAs($as ?? $this->user, 'sanctum')->withHeaders($this->headers)
        ->getJson("/api/v1/tours/{$this->tour->id}")->assertOk();
});

it('captures one snapshot per resource with its role at departure', function (): void {
    ($this->departTour)();

    $rows = TourResourceSnapshot::where('tour_id', $this->tour->id)->get();
    $roles = $rows->mapWithKeys(fn (TourResourceSnapshot $r): array => ["{$r->resource_type}|{$r->resource_id}" => $r->role])->all();

    expect($rows)->toHaveCount(5)->and($roles)->toEqual([
        "driver|{$this->driver->id}" => 'driver',
        "driver|{$this->helper->id}" => 'crew',
        "vehicle|{$this->vehicle->id}" => 'vehicle',
        "trailer|{$this->trailer->id}" => 'trailer',
        "handling_equipment|{$this->equipment->id}" => 'handling_equipment',
    ]);
    $vehicle = $rows->firstWhere('role', 'vehicle');
    expect($vehicle->captured_at->toIso8601String())->toBe('2026-03-15T06:30:00+00:00')
        ->and($vehicle->snapshot['characteristics']['payload_capacity'])->toEqual('1000.000')
        ->and($vehicle->snapshot['costs'][0]['costType'])->toBe('per_km');
});

it('keeps the departed tour combination when the vehicle payload changes later', function (): void {
    ($this->departTour)();
    $this->vehicle->update(['payload_capacity' => 3000]);

    ($this->detail)()->assertJsonPath('data.combination.payloadKg', '1500.000')
        ->assertJsonPath('data.combination.trailers.0.id', $this->trailer->id);
});

it('estimates a departed tour with the per-km rate captured at departure', function (): void {
    ($this->departTour)();
    ResourceCost::where('resource_id', $this->vehicle->id)->update(['amount' => '1.50']);

    estimate($this, $this->tour)->assertOk()->assertJsonPath('data.total', '120.70')
        ->assertJsonPath('data.lines.0.rate', '0.8500');
});

it('writes nothing more on a second departure (mobile resend)', function (): void {
    ($this->departTour)();
    $first = TourResourceSnapshot::where('tour_id', $this->tour->id)->orderBy('id')->pluck('id')->all();

    $this->vehicle->update(['payload_capacity' => 3000]);
    ($this->departTour)('2026-03-15T07:00:00+00:00');

    expect(TourResourceSnapshot::where('tour_id', $this->tour->id)->orderBy('id')->pluck('id')->all())->toBe($first)
        ->and(TourResourceSnapshot::where('tour_id', $this->tour->id)->where('role', 'vehicle')->sole()->snapshot['characteristics']['payload_capacity'])->toEqual('1000.000');
});

it('reads current data for a completed tour without snapshot (before R6)', function (): void {
    $this->tour->update(['status' => TourStatus::COMPLETED]);
    $this->vehicle->update(['payload_capacity' => 3000]);

    ($this->detail)()->assertJsonPath('data.combination.payloadKg', '3500.000');
    expect(TourResourceSnapshot::where('tour_id', $this->tour->id)->exists())->toBeFalse();
});

it('never shows snapshot costs in the tour detail, even without resources.costs.view', function (): void {
    ($this->departTour)();
    $member = OrganizationUser::factory()->forOrganization($this->organization)->create(['is_owner' => false]);
    $role = organizationRole($this->organization, 'r_tours_view');
    givePermissions($role, ['tours.view']);
    giveRoles($this->organization->id, $member->user_id, [$role]);

    $response = ($this->detail)($member->user)->assertJsonPath('data.combination.payloadKg', '1500.000');

    expect($response->getContent())->not->toContain('costType')->not->toContain('0.8500')
        ->and($response->json('data'))->not->toHaveKey('costs');
});

it('prices a tour departing the day before with the rate valid on the tour date, frozen', function (): void {
    ResourceCost::where('resource_id', $this->vehicle->id)->update(['valid_to' => '2026-03-14']);
    costOn($this, 'vehicle', $this->vehicle->id, 'per_km', '1.10', '2026-03-15');
    ($this->departTour)('2026-03-14T20:30:00+00:00');
    ResourceCost::where('resource_id', $this->vehicle->id)->where('valid_from', '2026-03-15')->update(['amount' => '2.00']);

    estimate($this, $this->tour)->assertOk()->assertJsonPath('data.total', '156.20')->assertJsonPath('data.lines.0.rate', '1.1000');
});

it('charges a vehicle swapped in after departure at current rates, and not the one removed', function (): void {
    ($this->departTour)();
    $other = Vehicle::factory()->forOrganization($this->organization)->create();
    costOn($this, 'vehicle', $other->id, 'per_km', '1.00');
    $this->tour->newQuery()->whereKey($this->tour->id)->update(['vehicle_id' => $other->id]);

    $lines = estimate($this, $this->tour)->assertOk()->assertJsonPath('data.total', '142.00')->json('data.lines');
    expect(collect($lines)->pluck('resourceId')->all())->toBe([$other->id]);
});

it('falls back to the current rate when a departed tour moves to a day its snapshot has no rate for', function (): void {
    ResourceCost::where('resource_id', $this->vehicle->id)->update(['valid_to' => '2026-03-20']);
    costOn($this, 'vehicle', $this->vehicle->id, 'per_km', '1.00', '2026-03-21');
    ($this->departTour)();
    $this->tour->newQuery()->whereKey($this->tour->id)->update(['tour_date' => '2026-03-22']);

    estimate($this, $this->tour->fresh())->assertOk()->assertJsonPath('data.total', '142.00')
        ->assertJsonPath('data.lines.0.costType', 'per_km')->assertJsonPath('data.lines.0.rate', '1.0000');
});
