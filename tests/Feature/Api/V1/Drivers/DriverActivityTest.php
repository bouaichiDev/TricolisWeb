<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Tours\Models\ServiceExecution;
use App\Modules\Tours\Models\TourStop;
use Illuminate\Support\Carbon;
use Tests\Support\DriverActivities;
use Tests\Support\DriverLoading;

/**
 * Les temps du chauffeur au back-office : activités et résumé par jour
 * (fuseau de l'organisation), correction motivée et auditée.
 */
beforeEach(function (): void {
    $this->seed();
    Carbon::setTestNow('2026-10-31 12:00:00');
    $this->s = DriverLoading::scenario();
    $this->driver = $this->s->driver;
    $this->headers = ['X-Organization-Id' => $this->s->org->id];
    $this->api = fn () => $this->actingAs(authUser(), 'sanctum')->withHeaders($this->headers);
    $this->list = fn (string $query = 'from=2026-10-29&to=2026-10-31') => ($this->api)()->getJson("/api/v1/drivers/{$this->driver->id}/activities?{$query}");
    $this->at = fn (string $time): Carbon => Carbon::parse($time);
});

it('résume chaque jour : service, pauses, attentes, prestations, conduite et autres déduits, règle de pause', function (): void {
    DriverActivities::make($this->driver, 'work', ($this->at)('2026-10-31 06:00'));
    DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-31 09:00'), ($this->at)('2026-10-31 09:30'));
    DriverActivities::make($this->driver, 'waiting', ($this->at)('2026-10-31 10:00'), ($this->at)('2026-10-31 10:15'));
    DriverActivities::make($this->driver, 'work', ($this->at)('2026-10-30 07:00'), ($this->at)('2026-10-30 15:00'));
    DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-30 11:00'), ($this->at)('2026-10-30 11:45'));
    // Passe minuit (heure de Paris) : comptée tout entière le jour où elle commence.
    DriverActivities::make($this->driver, 'work', ($this->at)('2026-10-29 20:00'), ($this->at)('2026-10-30 01:00'));
    $stop = TourStop::where('tour_id', $this->s->tour->id)->firstOrFail();
    ServiceExecution::create([
        'order_service_id' => OrderService::findOrFail(($this->s->line)('B-1')->order_service_id)->id, 'tour_stop_id' => $stop->id,
        'started_at' => ($this->at)('2026-10-31 10:30'), 'ended_at' => ($this->at)('2026-10-31 10:50'),
        'started_at_device' => ($this->at)('2026-10-31 10:30'), 'ended_at_device' => ($this->at)('2026-10-31 10:50'),
    ]);

    $data = ($this->list)()->assertOk()->json('data');
    $days = collect($data['days'])->keyBy('date');

    expect($data['activities'])->toHaveCount(6)
        ->and($days['2026-10-31'])->toMatchArray(['minutes' => ['work' => 360, 'break' => 30, 'waiting' => 15], 'serviceMinutes' => 20, 'drivingAndOtherMinutes' => 295])
        ->and($days['2026-10-31']['breakRule'])->toBe(['afterMinutes' => 240, 'durationMinutes' => 45, 'workedWithoutBreakMinutes' => 330, 'due' => true, 'shortBreakMinutes' => 30])
        ->and($days['2026-10-30'])->toMatchArray(['minutes' => ['work' => 480, 'break' => 45, 'waiting' => 0], 'drivingAndOtherMinutes' => 435])
        ->and($days['2026-10-30']['breakRule'])->toMatchArray(['workedWithoutBreakMinutes' => 195, 'due' => false])
        ->and($days['2026-10-29']['minutes']['work'])->toBe(300);
});

it('applique la règle de pause du moment', function (): void {
    DriverActivities::make($this->driver, 'work', ($this->at)('2026-10-31 09:00'));
    $due = fn (): bool => collect(($this->list)('from=2026-10-31&to=2026-10-31')->json('data.days'))->sole()['breakRule']['due'];

    expect($due())->toBeFalse();
    config(['mobile.breaks.after_minutes' => 120]);
    expect($due())->toBeTrue();
});

it('refuse une période de plus de 31 jours ou à l’envers', function (string $query): void {
    ($this->list)($query)->assertStatus(422);
})->with(['trop longue' => 'from=2026-09-01&to=2026-10-31', 'à l’envers' => 'from=2026-10-31&to=2026-10-30']);

it('ne montre pas le chauffeur d’une autre organisation, et exige la permission', function (): void {
    $foreign = Driver::factory()->forOrganization(Organization::factory()->create())->create();
    $powerless = OrganizationUser::factory()->forOrganization($this->s->org)->create(['is_owner' => false])->user;

    ($this->api)()->getJson("/api/v1/drivers/{$foreign->id}/activities?from=2026-10-31&to=2026-10-31")->assertNotFound();
    $this->actingAs($powerless, 'sanctum')->withHeaders($this->headers)->getJson("/api/v1/drivers/{$this->driver->id}/activities?from=2026-10-31&to=2026-10-31")->assertForbidden();
});

it('corrige une activité : heures officielles du back-office, motif, version, audit', function (): void {
    $break = DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-31 09:00'), ($this->at)('2026-10-31 11:00'));

    $row = ($this->api)()->patchJson("/api/v1/driver-activities/{$break->id}", [
        'startedAt' => '2026-10-31T09:00:00+00:00', 'endedAt' => '2026-10-31T09:45:00+00:00', 'reason' => 'Oubli de fin de pause',
    ])->assertOk()->json('data');
    $audit = AuditLog::where('action', 'driver_activity.corrected')->sole();

    expect($row)->toMatchArray([
        'timeSource' => 'backoffice', 'source' => 'backoffice', 'corrected' => true, 'durationMinutes' => 45, 'version' => 2,
        'correctionReason' => 'Oubli de fin de pause', 'officialEnd' => '2026-10-31T09:45:00+00:00', 'endedAtDevice' => '2026-10-31T11:00:00+00:00',
    ])
        ->and($break->fresh()->corrected_by)->toBe(authUser()->id)
        ->and($audit->old_values)->toMatchArray(['officialEnd' => '2026-10-31T11:00:00+00:00', 'source' => 'device'])
        ->and($audit->new_values)->toMatchArray(['officialEnd' => '2026-10-31T09:45:00+00:00', 'reason' => 'Oubli de fin de pause']);
});

it('refuse une correction qui chevauche, à l’envers ou sans motif', function (array $payload): void {
    $break = DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-31 09:00'), ($this->at)('2026-10-31 09:30'));
    DriverActivities::make($this->driver, 'waiting', ($this->at)('2026-10-31 10:00'), ($this->at)('2026-10-31 10:30'));

    ($this->api)()->patchJson("/api/v1/driver-activities/{$break->id}", $payload)->assertStatus(422);
    expect($break->fresh()->version)->toBe(1)->and(AuditLog::where('action', 'driver_activity.corrected')->count())->toBe(0);
})->with([
    'chevauche une attente' => [['startedAt' => '2026-10-31T09:50:00+00:00', 'endedAt' => '2026-10-31T10:10:00+00:00', 'reason' => 'x']],
    'fin avant le début' => [['startedAt' => '2026-10-31T09:30:00+00:00', 'endedAt' => '2026-10-31T09:00:00+00:00', 'reason' => 'x']],
    'sans motif' => [['startedAt' => '2026-10-31T09:00:00+00:00', 'endedAt' => '2026-10-31T09:40:00+00:00']],
]);

it('exige la permission de corriger, et ne corrige pas hors de l’organisation', function (): void {
    $break = DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-31 09:00'), ($this->at)('2026-10-31 09:30'));
    $foreign = DriverActivities::make(Driver::factory()->forOrganization(Organization::factory()->create())->create(), 'break', ($this->at)('2026-10-31 09:00'));
    $membership = OrganizationUser::factory()->forOrganization($this->s->org)->create(['is_owner' => false]);
    $role = organizationRole($this->s->org);
    givePermissions($role, ['drivers.view', 'drivers.update']);
    giveRoles($this->s->org->id, $membership->user_id, [$role]);
    $payload = ['startedAt' => '2026-10-31T09:00:00+00:00', 'endedAt' => '2026-10-31T09:45:00+00:00', 'reason' => 'x'];

    $this->actingAs($membership->user, 'sanctum')->withHeaders($this->headers)->patchJson("/api/v1/driver-activities/{$break->id}", $payload)->assertForbidden();
    ($this->api)()->patchJson("/api/v1/driver-activities/{$foreign->id}", $payload)->assertNotFound();
    givePermissions($role, ['drivers.correct_activities']);
    $this->actingAs($membership->user, 'sanctum')->withHeaders($this->headers)->patchJson("/api/v1/driver-activities/{$break->id}", $payload)->assertOk();
});

it('refuse de supprimer un chauffeur qui a des temps de travail : ils se conservent', function (): void {
    DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-31 09:00'), ($this->at)('2026-10-31 09:45'));

    ($this->api)()->deleteJson("/api/v1/drivers/{$this->driver->id}")->assertUnprocessable()->assertJsonValidationErrors('driver');

    expect(Driver::whereKey($this->driver->id)->exists())->toBeTrue();
});
