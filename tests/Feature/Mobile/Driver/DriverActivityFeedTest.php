<?php

use App\Modules\Drivers\Models\Driver;
use Illuminate\Support\Carbon;
use Tests\Support\DriverActivities;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;

/**
 * L'instantané `driverActivities` : les activités du chauffeur depuis la veille
 * (fuseau de l'organisation), plus toute activité encore ouverte, quel que soit
 * son âge ; les types d'activité et la règle de pause servis en référentiel.
 */
beforeEach(function (): void {
    $this->seed();
    Carbon::setTestNow('2026-10-31 12:00:00');
    $this->s = DriverLoading::scenario();
    $this->get = fn (string $url) => $this->withHeaders(MobileUsers::headers($this, 'chauffeur@depot.test'))->getJson('/api/v1/mobile/'.$url);
});

it('sert les activités d’hier et d’aujourd’hui, une activité ancienne encore ouverte, pas les plus anciennes', function (): void {
    $driver = $this->s->driver;
    $today = DriverActivities::make($driver, 'break', now()->subMinutes(30));
    $yesterday = DriverActivities::make($driver, 'work', Carbon::parse('2026-10-30 06:00'), Carbon::parse('2026-10-30 15:00'));
    $forgotten = DriverActivities::make($driver, 'work', Carbon::parse('2026-10-26 06:00'));
    DriverActivities::make($driver, 'work', Carbon::parse('2026-10-28 06:00'), Carbon::parse('2026-10-28 15:00'));
    DriverActivities::make(Driver::findOrFail($this->s->other->driver_id), 'break', now()->subMinutes(10));

    $bootstrap = ($this->get)('sync/bootstrap?scope=driver')->assertOk()->json();
    $cursor = $bootstrap['cursor'];
    $changes = ($this->get)('sync/changes?scope=driver&since='.urlencode($cursor))->assertOk()->json();
    $served = collect($bootstrap['entities']['driverActivities']);

    expect($served->pluck('id')->sort()->values()->all())->toBe(collect([$today->id, $yesterday->id, $forgotten->id])->sort()->values()->all())
        ->and(collect($changes['upserts']['driverActivities'])->pluck('id')->sort()->values()->all())->toBe($served->pluck('id')->sort()->values()->all())
        ->and($served->firstWhere('id', $today->id))->toMatchArray([
            'activityId' => $today->client_reference, 'type' => 'break', 'tourId' => null, 'endedAt' => null, 'endedAtDevice' => null,
            'officialStart' => '2026-10-31T11:30:00+00:00', 'officialEnd' => null, 'timeSource' => 'device', 'durationMinutes' => null,
            'source' => 'device', 'corrected' => false, 'correctionReason' => null, 'version' => 1,
        ])
        ->and($served->firstWhere('id', $yesterday->id)['durationMinutes'])->toBe(540);
});

it('sert les types d’activité et la règle de pause du moment', function (): void {
    config(['mobile.breaks.after_minutes' => 120, 'mobile.driver.activities.waiting' => 'Attente client']);

    $settings = ($this->get)('sync/bootstrap?scope=driver')->assertOk()->json('referentials.settings');

    expect($settings['breaks'])->toBe(['afterMinutes' => 120, 'durationMinutes' => 45])
        ->and($settings['activities'])->toBe([
            ['code' => 'work', 'label' => 'Service', 'exclusive' => false, 'role' => 'work'],
            ['code' => 'break', 'label' => 'Pause', 'exclusive' => true, 'role' => 'break'],
            ['code' => 'waiting', 'label' => 'Attente client', 'exclusive' => true, 'role' => null],
        ]);
});
