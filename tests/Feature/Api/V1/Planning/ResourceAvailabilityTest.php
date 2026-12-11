<?php

use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Queries\ResourceDayQuery;
use App\Modules\Tours\Enums\TourStatus;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Tests\Support\AvailabilityFixtures as A;
use Tests\Support\EligibilityFixtures as F;
use Tests\Support\UnavailabilityFixtures as U;

// 2026-12-15 est un mardi ; l'organisation de test passe à Europe/Paris (UTC+1 en décembre).
beforeEach(function (): void {
    $this->seed();
    $this->organization = authOrganization();
    $this->organization->forceFill(['timezone' => 'Europe/Paris'])->save();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    CarbonImmutable::setTestNow('2026-12-10 09:00:00');
});

afterEach(fn () => CarbonImmutable::setTestNow());

function availability(object $test, array $query, $user = null)
{
    return $test->actingAs($user ?? authUser(), 'sanctum')->withHeaders($test->headers)
        ->getJson('/api/v1/planning/resource-availability?'.http_build_query($query));
}

function threeDrivers(object $test): array
{
    $free = F::person($test->organization);
    $leave = F::person($test->organization);
    $busy = F::person($test->organization);
    A::unavailable($test->organization, $leave, '2026-12-14 23:00:00', '2026-12-16 23:00:00', 'leave');
    $tour = F::tour($test->organization, [
        'status' => TourStatus::PLANNED, 'driver_id' => $busy->id,
        'planned_start_at' => '2026-12-15 08:00:00', 'planned_end_at' => '2026-12-15 12:00:00',
    ]);

    return [$free, $leave, $busy, $tour];
}

function rowOf($response, $resource): array
{
    return collect($response->json('data'))->firstWhere('resourceId', $resource->id);
}

it('lists a free, a leave and a busy driver for another day, ignoring tours for availableNow', function (): void {
    [$free, $leave, $busy, $tour] = threeDrivers($this);
    foreach ([$free, $leave, $busy] as $d) {
        A::slot($this->organization, $d, 2, '07:00', '17:00');
    }

    $response = availability($this, ['type' => 'driver', 'date' => '2026-12-15'])->assertOk();

    expect(rowOf($response, $free))->toMatchArray(['resourceType' => 'driver', 'code' => $free->code, 'name' => $free->name, 'availableNow' => true])
        ->and(rowOf($response, $free)['workSlots'])->toBe([['from' => '2026-12-15T07:00:00+01:00', 'to' => '2026-12-15T17:00:00+01:00']])
        ->and(rowOf($response, $free)['tours'])->toBe([])
        ->and(rowOf($response, $leave)['availableNow'])->toBeFalse()
        ->and(rowOf($response, $leave)['unavailabilities'])->toBe([[
            'from' => '2026-12-15T00:00:00+01:00', 'to' => '2026-12-17T00:00:00+01:00',
            'reason' => U::reason($this->organization, 'leave')->name,
        ]])
        ->and(rowOf($response, $busy)['availableNow'])->toBeTrue()
        ->and(rowOf($response, $busy)['tours'])->toBe([[
            'tourId' => $tour->id, 'tourNumber' => $tour->tour_number,
            'from' => '2026-12-15T08:00:00+01:00', 'to' => '2026-12-15T12:00:00+01:00',
        ]]);
});

it('evaluates availableNow at the current instant when the date is today', function (): void {
    [$free, $leave, $busy] = threeDrivers($this);
    $closed = F::person($this->organization);
    foreach ([$free, $leave, $busy] as $d) {
        A::slot($this->organization, $d, 2, '07:00', '17:00');
    }
    A::slot($this->organization, $closed, 2, '14:00', '17:00'); // pas encore commencé à 10:00

    CarbonImmutable::setTestNow('2026-12-15 09:00:00'); // 10:00 à Paris : dans la plage, tournée en cours
    $response = availability($this, ['type' => 'driver', 'date' => '2026-12-15'])->assertOk();
    expect(rowOf($response, $free)['availableNow'])->toBeTrue()
        ->and(rowOf($response, $leave)['availableNow'])->toBeFalse()
        ->and(rowOf($response, $busy)['availableNow'])->toBeFalse()
        ->and(rowOf($response, $closed)['availableNow'])->toBeFalse();

    CarbonImmutable::setTestNow('2026-12-15 14:00:00'); // 15:00 à Paris : tournée finie
    $response = availability($this, ['type' => 'driver', 'date' => '2026-12-15'])->assertOk();
    expect(rowOf($response, $busy)['availableNow'])->toBeTrue()
        ->and(rowOf($response, $closed)['availableNow'])->toBeTrue();

    CarbonImmutable::setTestNow('2026-12-15 17:00:00'); // 18:00 à Paris : hors horaires
    expect(rowOf(availability($this, ['type' => 'driver', 'date' => '2026-12-15']), $free)['availableNow'])->toBeFalse();
});

it('treats a non working day as unavailable, and a day without schedule as free', function (): void {
    $worker = F::person($this->organization);
    $free = F::person($this->organization);
    A::slot($this->organization, $worker, 3, '07:00', '17:00'); // mercredi seulement

    $response = availability($this, ['type' => 'driver', 'date' => '2026-12-15'])->assertOk();

    expect(rowOf($response, $worker)['availableNow'])->toBeFalse()->and(rowOf($response, $worker)['workSlots'])->toBe([])
        ->and(rowOf($response, $free)['availableNow'])->toBeTrue();
});

it('shows a slot crossing midnight from the previous evening', function (): void {
    $night = F::person($this->organization);
    A::slot($this->organization, $night, 1, '22:00', '06:00');

    $row = rowOf(availability($this, ['type' => 'driver', 'date' => '2026-12-15']), $night);

    expect($row['workSlots'])->toBe([['from' => '2026-12-14T22:00:00+01:00', 'to' => '2026-12-15T06:00:00+01:00']]);
});

it('filters by type and maps code and name per type', function (): void {
    $driver = F::person($this->organization);
    $vehicle = F::vehicle($this->organization);

    $drivers = availability($this, ['type' => 'driver', 'date' => '2026-12-15'])->assertOk();
    $vehicles = availability($this, ['type' => 'vehicle', 'date' => '2026-12-15'])->assertOk();

    expect(collect($drivers->json('data'))->pluck('resourceType')->unique()->all())->toBe(['driver'])
        ->and(collect($drivers->json('data'))->pluck('resourceId')->all())->toContain($driver->id)->not->toContain($vehicle->id)
        ->and(collect($vehicles->json('data'))->pluck('resourceId')->all())->not->toContain($driver->id)
        ->and(rowOf($vehicles, $vehicle))->toMatchArray(['resourceType' => 'vehicle', 'resourceId' => $vehicle->id, 'code' => $vehicle->code, 'name' => $vehicle->registration_number]);
});

it('lists helpers with drivers and excludes cancelled unavailabilities and tours', function (): void {
    $helper = F::person($this->organization, true);
    A::unavailable($this->organization, $helper, '2026-12-15 09:00:00', '2026-12-15 10:00:00', 'sick', ['cancelled_at' => now()]);
    F::tour($this->organization, ['status' => TourStatus::CANCELLED, 'driver_id' => $helper->id, 'planned_start_at' => '2026-12-15 08:00:00', 'planned_end_at' => '2026-12-15 12:00:00']);

    $row = rowOf(availability($this, ['type' => 'driver', 'date' => '2026-12-15'])->assertOk(), $helper);

    expect($row['unavailabilities'])->toBe([])->and($row['tours'])->toBe([]);
});

it('validates type and date', function (): void {
    availability($this, ['date' => '2026-12-15'])->assertUnprocessable()->assertJsonValidationErrors('type');
    availability($this, ['type' => 'spaceship', 'date' => '2026-12-15'])->assertUnprocessable()->assertJsonValidationErrors('type');
    availability($this, ['type' => 'driver'])->assertUnprocessable()->assertJsonValidationErrors('date');
    availability($this, ['type' => 'driver', 'date' => '15/12/2026'])->assertUnprocessable()->assertJsonValidationErrors('date');
});

it('requires availability and resource view permissions', function (): void {
    $count = 0;
    $make = function (array $codes) use (&$count) {
        $m = OrganizationUser::factory()->forOrganization($this->organization)->create(['is_owner' => false]);
        $role = organizationRole($this->organization, 'r_'.++$count);
        givePermissions($role, $codes);
        giveRoles($this->organization->id, $m->user_id, [$role]);

        return $m->user;
    };
    $query = ['type' => 'vehicle', 'date' => '2026-12-15'];

    availability($this, $query, $make(['resources.availability.view']))->assertForbidden();
    availability($this, $query, $make(['vehicles.view']))->assertForbidden();
    availability($this, $query, $make(['resources.availability.view', 'vehicles.view']))->assertOk();
});

it('answers 30 drivers with schedule, unavailability and tour in at most 4 queries', function (): void {
    $tour = F::tour($this->organization, ['status' => TourStatus::PLANNED, 'planned_start_at' => '2026-12-15 08:00:00', 'planned_end_at' => '2026-12-15 12:00:00']);
    foreach (range(1, 30) as $i) {
        $driver = F::person($this->organization);
        F::crew($tour, $driver);
        A::slot($this->organization, $driver, 2, '07:00', '17:00');
        A::unavailable($this->organization, $driver, '2026-12-15 09:00:00', '2026-12-15 10:00:00');
    }
    $query = app(ResourceDayQuery::class);
    $timezone = 'Europe/Paris';
    $organizationId = $this->organization->id;

    DB::flushQueryLog();
    DB::enableQueryLog();
    $all = $query->forDay(ResourceType::Driver, $organizationId, CarbonImmutable::parse('2026-12-15', $timezone), $timezone);
    $count = count(DB::getQueryLog());

    $rows = array_values(array_filter($all, fn (array $row): bool => $row['workSlots'] !== []));

    expect($count)->toBeLessThanOrEqual(4)->and($rows)->toHaveCount(30);
    foreach ($rows as $row) {
        expect($row['workSlots'])->toHaveCount(1)->and($row['unavailabilities'])->toHaveCount(1)->and($row['tours'])->toHaveCount(1)
            ->and($row['unavailabilities'][0]['reason'])->not->toBe('');
    }
});
