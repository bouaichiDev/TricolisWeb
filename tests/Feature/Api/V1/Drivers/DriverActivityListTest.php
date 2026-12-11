<?php

use App\Modules\Drivers\Models\Driver;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Providers\Models\Provider;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\Support\DriverActivities;
use Tests\Support\DriverLoading;

/**
 * Les temps des chauffeurs à l'échelle de l'organisation : filtres, période
 * bornée, pagination, et ce qu'une ligne montre (chauffeur, fournisseur, tournée).
 */
beforeEach(function (): void {
    $this->seed();
    Carbon::setTestNow('2026-10-31 12:00:00');
    $this->s = DriverLoading::scenario();
    $this->driver = $this->s->driver;
    $this->headers = ['X-Organization-Id' => $this->s->org->id];
    $this->api = fn () => $this->actingAs(authUser(), 'sanctum')->withHeaders($this->headers);
    $this->at = fn (string $time): Carbon => Carbon::parse($time);
    $this->list = fn (string $query = '') => ($this->api)()->getJson("/api/v1/driver-activities?from=2026-10-25&to=2026-10-31{$query}");
    $this->ids = fn (string $query = ''): array => collect(($this->list)($query)->assertOk()->json('data'))->pluck('id')->all();
    $this->otherDriver = Driver::factory()->forOrganization($this->s->org)->create([
        'provider_id' => Provider::factory()->create(['organization_id' => $this->s->org->id, 'name' => 'Transports Beta'])->id,
    ]);
});

it('liste les activités de l’organisation, les plus récentes d’abord, avec chauffeur, fournisseur, tournée et heures', function (): void {
    $old = DriverActivities::make($this->driver, 'work', ($this->at)('2026-10-30 06:00'), ($this->at)('2026-10-30 14:00'));
    $recent = DriverActivities::make($this->otherDriver, 'break', ($this->at)('2026-10-31 09:00'), ($this->at)('2026-10-31 09:45'), ['tour_id' => $this->s->tour->id]);

    $response = ($this->list)()->assertOk();

    expect(collect($response->json('data'))->pluck('id')->all())->toBe([$recent->id, $old->id])
        ->and($response->json('data.0'))->toMatchArray([
            'driverId' => $this->otherDriver->id, 'driverName' => $this->otherDriver->name, 'driverCode' => $this->otherDriver->code,
            'providerId' => $this->otherDriver->provider_id, 'providerName' => 'Transports Beta',
            'tourId' => $this->s->tour->id, 'tourNumber' => 'T-MOI', 'type' => 'break', 'anomaly' => null, 'timeSource' => 'device', 'day' => '2026-10-31',
            'startedAtDevice' => '2026-10-31T09:00:00+00:00', 'officialStart' => '2026-10-31T09:00:00+00:00', 'officialEnd' => '2026-10-31T09:45:00+00:00', 'durationMinutes' => 45,
        ])
        ->and($response->json('meta'))->toMatchArray(['currentPage' => 1, 'perPage' => 25, 'total' => 2, 'lastPage' => 1]);
});

it('filtre par chauffeur, fournisseur, tournée et type', function (): void {
    $mine = DriverActivities::make($this->driver, 'work', ($this->at)('2026-10-30 06:00'), ($this->at)('2026-10-30 14:00'), ['tour_id' => $this->s->tour->id]);
    $other = DriverActivities::make($this->otherDriver, 'break', ($this->at)('2026-10-31 09:00'), ($this->at)('2026-10-31 09:45'));

    expect(($this->ids)("&driverId={$this->driver->id}"))->toBe([$mine->id])
        ->and(($this->ids)("&providerId={$this->otherDriver->provider_id}"))->toBe([$other->id])
        ->and(($this->ids)("&tourId={$this->s->tour->id}"))->toBe([$mine->id])
        ->and(($this->ids)('&type=break'))->toBe([$other->id]);
});

it('filtre sur la période en jours de l’organisation, à l’heure officielle', function (): void {
    // 22 h 30 UTC le 24 : déjà le 25 à Paris (UTC+2 jusqu'au changement d'heure du 25) ; 21 h 30 UTC : encore le 24.
    $paris = DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-24 22:30'), ($this->at)('2026-10-24 22:50'));
    DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-24 21:30'), ($this->at)('2026-10-24 21:50'));
    // Reçue le 31, mais l'heure officielle est celle de l'appareil : le 24, hors période.
    DriverActivities::make($this->otherDriver, 'break', ($this->at)('2026-10-31 09:00'), ($this->at)('2026-10-31 09:10'), [
        'started_at_device' => ($this->at)('2026-10-24 09:00'), 'ended_at_device' => ($this->at)('2026-10-24 09:10'),
    ]);

    expect(($this->ids)())->toBe([$paris->id]);
});

it('ne garde que les anomalies, y compris une pause ouverte commencée avant la période', function (): void {
    $long = DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-30 09:00'), ($this->at)('2026-10-30 12:00'));
    DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-31 09:00'), ($this->at)('2026-10-31 09:20'));
    DriverActivities::make($this->driver, 'work', ($this->at)('2026-10-29 06:00'), ($this->at)('2026-10-29 14:00'));
    $forgotten = DriverActivities::make($this->otherDriver, 'break', ($this->at)('2026-10-20 09:00'));
    $corrected = DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-28 09:00'), ($this->at)('2026-10-28 12:00'), ['source' => 'backoffice']);

    $rows = collect(($this->list)('&anomaly=1')->assertOk()->json('data'));

    expect($rows->pluck('id')->all())->toBe([$long->id, $forgotten->id])
        ->and($rows->pluck('anomaly')->all())->toBe(['long_break', 'open_overnight'])
        // Sans le filtre, la période reste la période.
        ->and(($this->ids)())->not->toContain($forgotten->id)->toContain($corrected->id);
});

it('garde en anomalie une activité corrigée mais encore ouverte ; seule une activité corrigée et close en sort', function (): void {
    $open = DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-20 09:00'), null, ['source' => 'backoffice']);
    $closed = DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-30 09:00'), ($this->at)('2026-10-30 12:00'), ['source' => 'backoffice']);

    $rows = collect(($this->list)('&anomaly=1')->assertOk()->json('data'));

    expect($rows->pluck('id')->all())->toContain($open->id)->not->toContain($closed->id)
        ->and($rows->firstWhere('id', $open->id)['anomaly'])->toBe('open_overnight');
});

it('pagine', function (): void {
    foreach (['21', '22', '23', '28', '29'] as $day) {
        DriverActivities::make($this->driver, 'break', ($this->at)("2026-10-{$day} 09:00"), ($this->at)("2026-10-{$day} 09:10"));
    }

    $response = ($this->api)()->getJson('/api/v1/driver-activities?from=2026-10-21&to=2026-10-31&perPage=2&page=2')->assertOk();

    expect($response->json('meta'))->toMatchArray(['currentPage' => 2, 'perPage' => 2, 'total' => 5, 'lastPage' => 3])
        ->and(collect($response->json('data'))->pluck('officialStart')->all())->toBe(['2026-10-23T09:00:00+00:00', '2026-10-22T09:00:00+00:00'])
        ->and($response->json('links.next'))->toContain('page=3')->toContain('from=2026-10-21');
});

it('charge chauffeurs, fournisseurs et tournées en une fois : le nombre de requêtes ne suit pas celui des lignes', function (): void {
    $count = function (): int {
        DB::flushQueryLog();
        DB::enableQueryLog();
        ($this->list)()->assertOk();

        return count(DB::getQueryLog());
    };
    DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-30 09:00'), ($this->at)('2026-10-30 09:10'), ['tour_id' => $this->s->tour->id]);
    $one = $count();
    foreach (range(1, 6) as $index) {
        $driver = Driver::factory()->forOrganization($this->s->org)->create(['provider_id' => Provider::factory()->create(['organization_id' => $this->s->org->id])->id]);
        DriverActivities::make($driver, 'break', ($this->at)("2026-10-30 1{$index}:00"), ($this->at)("2026-10-30 1{$index}:10"), ['tour_id' => $this->s->other->id]);
    }

    expect($count())->toBe($one);
});

it('exige une période d’au plus 31 jours, ordonnée, et des filtres valides', function (string $query, string $field): void {
    ($this->api)()->getJson("/api/v1/driver-activities?{$query}")->assertUnprocessable()->assertJsonValidationErrors($field);
})->with([
    'sans début' => ['to=2026-10-31', 'from'],
    'sans fin' => ['from=2026-10-31', 'to'],
    'trop longue' => ['from=2026-09-01&to=2026-10-31', 'to'],
    'à l’envers' => ['from=2026-10-31&to=2026-10-30', 'to'],
    'type inconnu' => ['from=2026-10-31&to=2026-10-31&type=sieste', 'type'],
    'chauffeur invalide' => ['from=2026-10-31&to=2026-10-31&driverId=abc', 'driverId'],
]);

it('accepte exactement 31 jours', function (): void {
    ($this->api)()->getJson('/api/v1/driver-activities?from=2026-10-01&to=2026-10-31')->assertOk();
});

it('reste dans l’organisation : aucune ligne étrangère, même filtrée sur un chauffeur étranger', function (): void {
    $foreign = Driver::factory()->forOrganization(Organization::factory()->create())->create();
    DriverActivities::make($foreign, 'break', ($this->at)('2026-10-30 09:00'));

    expect(($this->ids)())->toBe([])->and(($this->ids)("&driverId={$foreign->id}"))->toBe([]);
});

it('exige `drivers.view`', function (): void {
    $membership = OrganizationUser::factory()->forOrganization($this->s->org)->create(['is_owner' => false]);
    $as = fn () => $this->actingAs($membership->user, 'sanctum')->withHeaders($this->headers);

    $as()->getJson('/api/v1/driver-activities?from=2026-10-30&to=2026-10-31')->assertForbidden();
    $as()->getJson('/api/v1/driver-activities/settings')->assertForbidden();

    $role = organizationRole($this->s->org);
    givePermissions($role, ['drivers.view']);
    giveRoles($this->s->org->id, $membership->user_id, [$role]);

    $as()->getJson('/api/v1/driver-activities?from=2026-10-30&to=2026-10-31')->assertOk();
    $as()->getJson('/api/v1/driver-activities/settings')->assertOk();
});

it('sert les types, la règle et le seuil dont l’écran a besoin', function (): void {
    config(['mobile.driver.long_break_minutes' => 90]);

    expect(($this->api)()->getJson('/api/v1/driver-activities/settings')->assertOk()->json('data'))->toBe([
        'types' => [
            ['code' => 'work', 'label' => 'Service', 'exclusive' => false, 'role' => 'work'],
            ['code' => 'break', 'label' => 'Pause', 'exclusive' => true, 'role' => 'break'],
            ['code' => 'waiting', 'label' => 'Attente', 'exclusive' => true, 'role' => null],
        ],
        'breaks' => ['afterMinutes' => 240, 'durationMinutes' => 45],
        'anomalies' => ['longBreakMinutes' => 90],
    ]);
});
