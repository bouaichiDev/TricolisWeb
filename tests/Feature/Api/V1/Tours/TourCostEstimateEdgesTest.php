<?php

use App\Modules\Drivers\Models\Driver;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Tours\Enums\TourStopStatus;
use App\Modules\Tours\Models\Tour;
use Illuminate\Support\Facades\DB;

require_once __DIR__.'/TourCostScenario.php';

beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->vehicle = Vehicle::factory()->forOrganization($this->organization)->create();
    $this->driver = Driver::factory()->forOrganization($this->organization)->create();
});

it('excludes a per-km line and warns once when the distance is unknown', function (): void {
    $tour = costTour($this, ['vehicle_id' => $this->vehicle->id, 'distance_meters' => 0]);
    costOn($this, 'vehicle', $this->vehicle->id, 'per_km', '0.85');
    costOn($this, 'vehicle', $this->vehicle->id, 'per_day', '120');

    $response = estimate($this, $tour)->assertOk()
        ->assertJsonPath('data.total', '120.00')
        ->assertJsonPath('data.warnings', ['Distance inconnue : calculez l’itinéraire de la tournée.']);
    $km = collect($response->json('data.lines'))->firstWhere('costType', 'per_km');
    expect($km['quantity'])->toBeNull()->and($km['amount'])->toBeNull()->and($km['rate'])->toBe('0.8500');
});

it('falls back to planned hours for per-hour, and warns when duration is unknown', function (): void {
    costOn($this, 'driver', $this->driver->id, 'per_hour', '20');
    $planned = costTour($this, ['driver_id' => $this->driver->id, 'working_time_minutes' => 0,
        'planned_start_at' => '2026-03-15 08:00:00', 'planned_end_at' => '2026-03-15 12:30:00']);
    $unknown = costTour($this, ['driver_id' => $this->driver->id, 'working_time_minutes' => 0]);

    estimate($this, $planned)->assertOk()->assertJsonPath('data.total', '90.00')->assertJsonPath('data.warnings', []);
    estimate($this, $unknown)->assertOk()->assertJsonPath('data.total', '0.00')
        ->assertJsonPath('data.warnings', ['Durée inconnue : renseignez les heures prévues de la tournée.']);
});

it('excludes foreign-currency services from revenue and warns', function (): void {
    $tour = costTour($this);
    $foreign = $this->organization->currency_code === 'USD' ? 'CHF' : 'USD';
    stopWithService($this, $tour, TourStopStatus::PENDING, '100.00');
    stopWithService($this, $tour, TourStopStatus::PENDING, '50.00', $foreign);
    stopWithService($this, $tour, TourStopStatus::PENDING, '70.00', $foreign);

    estimate($this, $tour)->assertOk()->assertJsonPath('data.revenue', '100.00')
        ->assertJsonPath('data.warnings', ['Prestations en devise étrangère exclues du chiffre d’affaires.']);
});

it('rounds amounts half up to two decimals, and keeps the four decimals of the rate', function (): void {
    $tour = costTour($this, ['vehicle_id' => $this->vehicle->id, 'distance_meters' => 1000]);
    costOn($this, 'vehicle', $this->vehicle->id, 'per_km', '0.1250');

    estimate($this, $tour)->assertOk()->assertJsonPath('data.total', '0.13')
        ->assertJsonPath('data.lines.0.rate', '0.1250')->assertJsonPath('data.lines.0.amount', '0.13');
});

it('counts the planned hours of a night tour across midnight, as its window does', function (): void {
    costOn($this, 'driver', $this->driver->id, 'per_hour', '20');
    $night = costTour($this, ['driver_id' => $this->driver->id, 'working_time_minutes' => 0,
        'planned_start_at' => '2026-03-15 22:00:00', 'planned_end_at' => '2026-03-15 06:00:00']);

    estimate($this, $night)->assertOk()->assertJsonPath('data.total', '160.00')
        ->assertJsonPath('data.lines.0.quantity', '8.00')->assertJsonPath('data.warnings', []);
});

it('requires resources.costs.view and the tour view permission', function (): void {
    $tour = costTour($this);
    $make = function (array $codes) {
        $m = OrganizationUser::factory()->forOrganization($this->organization)->create(['is_owner' => false]);
        $role = organizationRole($this->organization, 'r_'.implode('_', $codes));
        givePermissions($role, $codes);
        giveRoles($this->organization->id, $m->user_id, [$role]);

        return $m->user;
    };

    estimate($this, $tour, $make(['tours.view']))->assertForbidden();
    estimate($this, $tour, $make(['resources.costs.view']))->assertForbidden();
    estimate($this, $tour, $make(['resources.costs.view', 'tours.view']))->assertOk();
});

it('answers 404 for another organization’s tour', function (): void {
    $foreign = Tour::factory()->create();

    estimate($this, $foreign)->assertNotFound();
});

it('keeps the query count independent of the number of resources', function (): void {
    $count = function (int $extra): int {
        $tour = costTour($this, ['vehicle_id' => $this->vehicle->id, 'driver_id' => $this->driver->id, 'distance_meters' => 1000, 'working_time_minutes' => 60]);
        costOn($this, 'vehicle', $this->vehicle->id, 'per_km', '1');
        for ($i = 0; $i < $extra; $i++) {
            $crew = Driver::factory()->forOrganization($this->organization)->create();
            linkRow('tour_crew_members', ['tour_id' => $tour->id, 'driver_id' => $crew->id, 'role' => 'helper']);
            costOn($this, 'driver', $crew->id, 'per_hour', '10');
            costOn($this, 'driver', $crew->id, 'per_tour', '10');
        }
        estimate($this, $tour)->assertOk();
        DB::flushQueryLog();
        DB::enableQueryLog();
        estimate($this, $tour)->assertOk();

        return count(DB::getQueryLog());
    };
    $few = $count(1);
    $many = $count(6);

    expect($many)->toBe($few)->and($many)->toBeLessThanOrEqual(30);
});
