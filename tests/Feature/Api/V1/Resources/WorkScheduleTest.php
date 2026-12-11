<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Resources\Models\ResourceWorkSchedule;

beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->vehicle = Vehicle::factory()->forOrganization($this->organization)->create();
    $this->url = "/api/v1/resources/vehicle/{$this->vehicle->id}/work-schedule";
});

function putSchedule(object $test, array $body, ?string $url = null)
{
    return $test->actingAs($test->user, 'sanctum')->withHeaders($test->headers)->putJson($url ?? $test->url, $body);
}

function slot(int $weekday, string $from, string $to): array
{
    return ['weekday' => $weekday, 'startsAt' => $from, 'endsAt' => $to];
}

it('accepts several slots on the same day', function (): void {
    putSchedule($this, ['slots' => [slot(1, '07:00', '12:00'), slot(1, '13:00', '17:00')]])
        ->assertOk()->assertJsonCount(1, 'data')->assertJsonCount(2, 'data.0.slots');

    expect(ResourceWorkSchedule::count())->toBe(2);
});

it('refuses overlapping slots on the same day', function (): void {
    putSchedule($this, ['slots' => [slot(1, '07:00', '12:00'), slot(1, '11:00', '15:00')]])
        ->assertUnprocessable()
        ->assertJsonPath('errors.slots.0', 'Les plages du lundi se chevauchent.');
});

it('allows touching boundaries', function (): void {
    putSchedule($this, ['slots' => [slot(2, '07:00', '12:00'), slot(2, '12:00', '17:00')]])->assertOk();
});

it('refuses a slot that starts and ends at the same time', function (): void {
    putSchedule($this, ['slots' => [slot(1, '08:00', '08:00')]])->assertUnprocessable()->assertJsonValidationErrors('slots');
});

it('refuses an invalid weekday or time', function (array $bad): void {
    putSchedule($this, ['slots' => [$bad]])->assertUnprocessable()->assertJsonValidationErrors('slots');
})->with([
    'weekday 0' => [slot(0, '08:00', '12:00')],
    'weekday 8' => [slot(8, '08:00', '12:00')],
    'bad time' => [slot(1, '25:00', '12:00')],
    'seconds' => [slot(1, '08:00:30', '12:00')],
]);

it('accepts a slot crossing midnight', function (): void {
    putSchedule($this, ['slots' => [slot(1, '22:00', '06:00')]])->assertOk();
});

it('refuses a midnight tail overlapping the next day slot', function (): void {
    putSchedule($this, ['slots' => [slot(1, '22:00', '06:00'), slot(2, '05:00', '09:00')]])
        ->assertUnprocessable()
        ->assertJsonPath('errors.slots.0', 'Les plages du mardi se chevauchent.');
});

it('wraps the midnight tail from sunday to monday', function (): void {
    putSchedule($this, ['slots' => [slot(7, '22:00', '06:00'), slot(1, '00:00', '01:00')]])
        ->assertUnprocessable()
        ->assertJsonPath('errors.slots.0', 'Les plages du lundi se chevauchent.');
});

it('accepts a midnight tail touching the next day slot', function (): void {
    putSchedule($this, ['slots' => [slot(1, '22:00', '06:00'), slot(2, '06:00', '09:00')]])->assertOk();
});

it('replaces the slots of the exact same period', function (): void {
    putSchedule($this, ['validFrom' => '2027-01-01', 'validTo' => '2027-06-30', 'slots' => [slot(1, '07:00', '12:00')]])->assertOk();
    putSchedule($this, ['validFrom' => '2027-01-01', 'validTo' => '2027-06-30', 'slots' => [slot(3, '08:00', '16:00')]])
        ->assertOk()->assertJsonPath('data.0.slots.0.weekday', 3);

    expect(ResourceWorkSchedule::count())->toBe(1);
    $log = AuditLog::where('action', 'resource.work_schedule_synced')->get()
        ->first(fn (AuditLog $l) => ($l->old_values['slots'] ?? []) !== []);
    expect($log->old_values['slots'][0]['weekday'])->toBe(1)->and($log->new_values['slots'][0]['weekday'])->toBe(3);
});

it('refuses a different period overlapping an existing one', function (): void {
    putSchedule($this, ['validFrom' => '2027-01-01', 'validTo' => '2027-06-30', 'slots' => [slot(1, '07:00', '12:00')]])->assertOk();

    putSchedule($this, ['validFrom' => '2027-06-30', 'slots' => [slot(1, '07:00', '12:00')]])
        ->assertUnprocessable()->assertJsonValidationErrors('slots');
    putSchedule($this, ['validFrom' => '2027-07-01', 'slots' => [slot(1, '07:00', '12:00')]])->assertOk();
});

it('removes the schedule of a period with an empty slot list', function (): void {
    putSchedule($this, ['slots' => [slot(1, '07:00', '12:00')]])->assertOk();
    putSchedule($this, ['slots' => []])->assertOk()->assertJsonCount(0, 'data');

    expect(ResourceWorkSchedule::count())->toBe(0);
});

it('lists the schedules grouped by period, nulls first, slots sorted', function (): void {
    putSchedule($this, ['validFrom' => '2027-07-01', 'slots' => [slot(2, '08:00', '12:00'), slot(1, '13:00', '17:00'), slot(1, '07:00', '12:00')]])->assertOk();
    putSchedule($this, ['validTo' => '2027-06-30', 'slots' => [slot(5, '06:00', '14:00')]])->assertOk();

    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)->getJson($this->url)
        ->assertOk()
        ->assertJsonPath('data.0.validFrom', null)
        ->assertJsonPath('data.0.validTo', '2027-06-30')
        ->assertJsonPath('data.1.validFrom', '2027-07-01')
        ->assertJsonPath('data.1.slots.0', ['weekday' => 1, 'startsAt' => '07:00', 'endsAt' => '12:00'])
        ->assertJsonPath('data.1.slots.1.startsAt', '13:00')
        ->assertJsonPath('data.1.slots.2.weekday', 2);
});

it('answers 404 for a resource of another organization or an unknown type', function (): void {
    $foreign = Trailer::factory()->create();

    putSchedule($this, ['slots' => []], "/api/v1/resources/trailer/{$foreign->id}/work-schedule")->assertNotFound();
    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->getJson("/api/v1/resources/trailer/{$foreign->id}/work-schedule")->assertNotFound();
    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->getJson("/api/v1/resources/spaceship/{$this->vehicle->id}/work-schedule")->assertNotFound();
});

it('requires both availability and resource view permissions to read, and manage with the resource view to write', function (): void {
    $count = 0;
    $make = function (array $codes) use (&$count) {
        $m = OrganizationUser::factory()->forOrganization($this->organization)->create(['is_owner' => false]);
        $role = organizationRole($this->organization, 'r_'.++$count);
        givePermissions($role, $codes);
        giveRoles($this->organization->id, $m->user_id, [$role]);

        return $m->user;
    };
    $get = fn ($u) => $this->actingAs($u, 'sanctum')->withHeaders($this->headers)->getJson($this->url);

    $get($make(['resources.availability.view']))->assertForbidden();
    $get($make(['vehicles.view']))->assertForbidden();
    $get($make(['resources.availability.view', 'vehicles.view']))->assertOk();

    $reader = $make(['resources.availability.view', 'vehicles.view']);
    $this->actingAs($reader, 'sanctum')->withHeaders($this->headers)->putJson($this->url, ['slots' => []])->assertForbidden();
    $this->actingAs($make(['resources.availability.manage']), 'sanctum')->withHeaders($this->headers)
        ->putJson($this->url, ['slots' => []])->assertForbidden();
    $this->actingAs($make(['resources.availability.manage', 'vehicles.view']), 'sanctum')->withHeaders($this->headers)
        ->putJson($this->url, ['slots' => []])->assertOk();
});
