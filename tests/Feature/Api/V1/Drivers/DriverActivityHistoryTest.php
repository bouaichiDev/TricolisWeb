<?php

use App\Modules\Drivers\Models\Driver;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Organizations\Models\OrganizationUser;
use Illuminate\Support\Carbon;
use Tests\Support\DriverActivities;
use Tests\Support\DriverLoading;

/**
 * L'historique d'une activité : qui, quand, pourquoi, heures avant et après.
 * Lisible avec `drivers.view` : qui contrôle les temps n'a pas besoin du journal
 * d'audit entier de l'organisation (`audit.view`).
 */
beforeEach(function (): void {
    $this->seed();
    Carbon::setTestNow('2026-10-31 12:00:00');
    $this->s = DriverLoading::scenario();
    $this->driver = $this->s->driver;
    $this->headers = ['X-Organization-Id' => $this->s->org->id];
    $this->api = fn () => $this->actingAs(authUser(), 'sanctum')->withHeaders($this->headers);
    $this->at = fn (string $time): Carbon => Carbon::parse($time);
});

it('rend les corrections, les plus récentes d’abord, avec anciennes et nouvelles valeurs, auteur et motif', function (): void {
    $break = DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-31 09:00'), ($this->at)('2026-10-31 11:00'));
    $other = DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-30 09:00'), ($this->at)('2026-10-30 11:00'));
    $correct = fn ($activity, string $end, string $reason) => ($this->api)()->patchJson("/api/v1/driver-activities/{$activity->id}", [
        'startedAt' => $activity->officialStart()->toIso8601String(), 'endedAt' => $end, 'reason' => $reason,
    ])->assertOk();

    $correct($break, '2026-10-31T09:50:00+00:00', 'Fin de pause oubliée');
    Carbon::setTestNow('2026-10-31 12:05:00');
    $correct($break->fresh(), '2026-10-31T09:45:00+00:00', 'Erreur de saisie');
    $correct($other, '2026-10-30T09:50:00+00:00', 'Autre activité');

    $rows = ($this->api)()->getJson("/api/v1/driver-activities/{$break->id}/history")->assertOk()->json('data');

    expect($rows)->toHaveCount(2)
        ->and($rows[0])->toMatchArray([
            'action' => 'driver_activity.corrected', 'reason' => 'Erreur de saisie', 'userId' => authUser()->id,
            'userName' => authUser()->fullName(), 'createdAt' => '2026-10-31T12:05:00+00:00',
        ])
        ->and($rows[0]['oldValues'])->toMatchArray(['officialEnd' => '2026-10-31T09:50:00+00:00', 'source' => 'backoffice'])
        ->and($rows[0]['newValues'])->toMatchArray(['officialEnd' => '2026-10-31T09:45:00+00:00'])
        ->and($rows[1]['reason'])->toBe('Fin de pause oubliée')
        ->and($rows[1]['oldValues'])->toMatchArray(['officialEnd' => '2026-10-31T11:00:00+00:00', 'source' => 'device']);
});

it('rend la création d’une activité oubliée', function (): void {
    $id = ($this->api)()->postJson("/api/v1/drivers/{$this->driver->id}/activities", [
        'type' => 'break', 'startedAt' => '2026-10-31T09:00:00+00:00', 'endedAt' => '2026-10-31T09:45:00+00:00', 'reason' => 'Pause non déclarée',
    ])->assertCreated()->json('data.id');

    $rows = ($this->api)()->getJson("/api/v1/driver-activities/{$id}/history")->assertOk()->json('data');

    expect($rows)->toHaveCount(1)
        ->and($rows[0])->toMatchArray(['action' => 'driver_activity.created', 'reason' => 'Pause non déclarée', 'oldValues' => null]);
});

it('ne sert pas l’historique d’une autre organisation, et se contente de `drivers.view`', function (): void {
    $break = DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-31 09:00'), ($this->at)('2026-10-31 09:30'));
    $foreign = DriverActivities::make(Driver::factory()->forOrganization(Organization::factory()->create())->create(), 'break', ($this->at)('2026-10-31 09:00'));
    $membership = OrganizationUser::factory()->forOrganization($this->s->org)->create(['is_owner' => false]);
    $as = fn () => $this->actingAs($membership->user, 'sanctum')->withHeaders($this->headers);

    ($this->api)()->getJson("/api/v1/driver-activities/{$foreign->id}/history")->assertNotFound();
    $as()->getJson("/api/v1/driver-activities/{$break->id}/history")->assertForbidden();

    $role = organizationRole($this->s->org);
    givePermissions($role, ['drivers.view']);
    giveRoles($this->s->org->id, $membership->user_id, [$role]);

    $as()->getJson("/api/v1/driver-activities/{$break->id}/history")->assertOk();
    $as()->getJson('/api/v1/audit-logs?entityId='.$break->id)->assertForbidden();
});
