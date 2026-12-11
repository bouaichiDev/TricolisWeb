<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Drivers\Models\DriverActivity;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Organizations\Models\OrganizationUser;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Tests\Support\DriverActivities;
use Tests\Support\DriverLoading;

/**
 * Le back-office crée une activité oubliée par le chauffeur : motif, audit,
 * mêmes règles de chevauchement et d'ordre que la correction, pas d'heure à venir.
 */
beforeEach(function (): void {
    $this->seed();
    Carbon::setTestNow('2026-10-31 12:00:00');
    $this->s = DriverLoading::scenario();
    $this->driver = $this->s->driver;
    $this->headers = ['X-Organization-Id' => $this->s->org->id];
    $this->api = fn () => $this->actingAs(authUser(), 'sanctum')->withHeaders($this->headers);
    $this->payload = ['type' => 'break', 'startedAt' => '2026-10-31T09:00:00+00:00', 'endedAt' => '2026-10-31T09:45:00+00:00', 'reason' => 'Pause oubliée'];
});

it('crée l’activité : heures officielles du back-office, motif, clé générée, audit', function (): void {
    $row = ($this->api)()->postJson("/api/v1/drivers/{$this->driver->id}/activities", $this->payload)->assertCreated()->json('data');
    $activity = DriverActivity::sole();
    $audit = AuditLog::where('action', 'driver_activity.created')->sole();

    expect($row)->toMatchArray([
        'type' => 'break', 'timeSource' => 'backoffice', 'source' => 'backoffice', 'corrected' => true, 'correctionReason' => 'Pause oubliée',
        'officialStart' => '2026-10-31T09:00:00+00:00', 'officialEnd' => '2026-10-31T09:45:00+00:00', 'durationMinutes' => 45,
        'startedAtDevice' => null, 'endedAtDevice' => null, 'driverId' => $this->driver->id,
    ])
        ->and(Str::isUuid($activity->client_reference))->toBeTrue()->and($activity->corrected_by)->toBe(authUser()->id)
        ->and($audit->entity_id)->toBe($activity->id)->and($audit->old_values)->toBeNull()
        ->and($audit->new_values)->toMatchArray(['type' => 'break', 'officialEnd' => '2026-10-31T09:45:00+00:00', 'reason' => 'Pause oubliée']);
});

it('crée une activité encore ouverte, et la sert au chauffeur', function (): void {
    $row = ($this->api)()->postJson("/api/v1/drivers/{$this->driver->id}/activities", [...$this->payload, 'type' => 'work', 'endedAt' => null])->assertCreated()->json('data');

    expect($row)->toMatchArray(['endedAt' => null, 'officialEnd' => null, 'durationMinutes' => null])
        ->and(DriverActivity::sole()->isOpen())->toBeTrue();
});

it('refuse un type inconnu, une période à l’envers, à venir, qui chevauche ou sans motif', function (array $change): void {
    DriverActivities::make($this->driver, 'waiting', Carbon::parse('2026-10-31 10:00'), Carbon::parse('2026-10-31 10:30'));

    ($this->api)()->postJson("/api/v1/drivers/{$this->driver->id}/activities", array_merge($this->payload, $change))->assertUnprocessable();

    expect(DriverActivity::count())->toBe(1)->and(AuditLog::where('action', 'driver_activity.created')->count())->toBe(0);
})->with([
    'type inconnu' => [['type' => 'sieste']],
    'à l’envers' => [['startedAt' => '2026-10-31T09:45:00+00:00', 'endedAt' => '2026-10-31T09:00:00+00:00']],
    'début à venir' => [['startedAt' => '2026-10-31T13:00:00+00:00', 'endedAt' => null]],
    'fin à venir' => [['endedAt' => '2026-10-31T13:00:00+00:00']],
    'chevauche' => [['startedAt' => '2026-10-31T10:10:00+00:00', 'endedAt' => '2026-10-31T10:20:00+00:00']],
    'sans motif' => [['reason' => '']],
]);

it('exige la permission de corriger, et ne crée rien hors de l’organisation', function (): void {
    $foreign = Driver::factory()->forOrganization(Organization::factory()->create())->create();
    $membership = OrganizationUser::factory()->forOrganization($this->s->org)->create(['is_owner' => false]);
    $role = organizationRole($this->s->org);
    givePermissions($role, ['drivers.view', 'drivers.update']);
    giveRoles($this->s->org->id, $membership->user_id, [$role]);
    $post = fn () => $this->actingAs($membership->user, 'sanctum')->withHeaders($this->headers)->postJson("/api/v1/drivers/{$this->driver->id}/activities", $this->payload);

    $post()->assertForbidden();
    ($this->api)()->postJson("/api/v1/drivers/{$foreign->id}/activities", $this->payload)->assertNotFound();
    expect(DriverActivity::count())->toBe(0);
    givePermissions($role, ['drivers.correct_activities']);
    $post()->assertCreated();
});

it('refuse de corriger une activité avec des heures à venir', function (array $change): void {
    $break = DriverActivities::make($this->driver, 'break', Carbon::parse('2026-10-31 09:00'), Carbon::parse('2026-10-31 09:30'));

    ($this->api)()->patchJson("/api/v1/driver-activities/{$break->id}", array_merge($this->payload, $change))->assertUnprocessable();

    expect($break->fresh()->version)->toBe(1);
})->with([
    'fin à venir' => [['endedAt' => '2026-10-31T12:30:00+00:00']],
    'début à venir' => [['startedAt' => '2026-10-31T12:30:00+00:00', 'endedAt' => null]],
]);
