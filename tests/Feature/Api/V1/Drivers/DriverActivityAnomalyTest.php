<?php

use App\Modules\Drivers\Models\DriverActivity;
use Illuminate\Support\Carbon;
use Tests\Support\DriverActivities;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;

/**
 * L'anomalie d'une activité : une valeur calculée, pour l'affichage et le
 * contrôle, jamais une correction. Pause longue au-delà du seuil paramétré,
 * activité restée ouverte depuis un jour précédent (fuseau de l'organisation).
 */
beforeEach(function (): void {
    $this->seed();
    Carbon::setTestNow('2026-10-31 12:00:00');
    $this->s = DriverLoading::scenario();
    $this->driver = $this->s->driver;
    $this->headers = ['X-Organization-Id' => $this->s->org->id];
    $this->api = fn () => $this->actingAs(authUser(), 'sanctum')->withHeaders($this->headers);
    $this->at = fn (string $time): Carbon => Carbon::parse($time);
    // Le chauffeur n'a pas de service ce jour-là : l'activité compte le jour où elle commence.
    $this->anomaly = function (DriverActivity $activity, string $from = '2026-10-25', string $to = '2026-10-31'): ?string {
        $rows = collect(($this->api)()->getJson("/api/v1/drivers/{$this->driver->id}/activities?from={$from}&to={$to}")->assertOk()->json('data.activities'));

        return $rows->firstWhere('id', $activity->id)['anomaly'];
    };
});

it('signale une pause restée ouverte depuis un jour précédent, au fuseau de l’organisation', function (): void {
    // 23 h à Paris le 31, il est 00 h 30 le 1er : même jour UTC, mais pas à Paris.
    Carbon::setTestNow('2026-10-31 23:30:00');
    $break = DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-31 22:00'));

    expect(($this->anomaly)($break, '2026-10-31', '2026-10-31'))->toBe('open_overnight');
});

it('ne prend pas une courte pause à cheval sur minuit pour un oubli', function (): void {
    // 23 h 50 à Paris, il est 00 h 30 : 40 minutes, moins qu'une pause complète.
    Carbon::setTestNow('2026-10-31 23:30:00');
    $break = DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-31 22:50'));

    expect(($this->anomaly)($break, '2026-10-31', '2026-10-31'))->toBeNull();
});

it('garde l’alerte d’une activité corrigée mais encore ouverte : l’oubli demeure', function (): void {
    $break = DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-30 09:00'));

    $row = ($this->api)()->patchJson("/api/v1/driver-activities/{$break->id}", [
        'startedAt' => '2026-10-30T10:00:00+00:00', 'endedAt' => null, 'reason' => 'Début corrigé, fin inconnue',
    ])->assertOk()->json('data');

    expect($row['anomaly'])->toBe('open_overnight');
});

it('ne prend pas pour une nuit ce qui n’est un changement de jour qu’en UTC', function (): void {
    // 00 h 30 à Paris le 31, à midi UTC le même 31 : jour UTC précédent, même jour à Paris.
    config(['mobile.driver.long_break_minutes' => 2000]);
    $break = DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-30 23:30'));

    expect(($this->anomaly)($break))->toBeNull();
});

it('préfère l’ouverture de nuit à la durée, quand les deux valent', function (): void {
    $break = DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-30 09:00'));

    expect(($this->anomaly)($break))->toBe('open_overnight');
});

it('signale une pause close au-delà du seuil, pas celle qui l’atteint', function (string $end, ?string $expected): void {
    $break = DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-31 09:00'), ($this->at)($end));

    expect(($this->anomaly)($break))->toBe($expected);
})->with([
    'au-delà du seuil' => ['2026-10-31 11:01', 'long_break'],
    'pile au seuil' => ['2026-10-31 11:00', null],
    'courte' => ['2026-10-31 09:20', null],
]);

it('signale une pause encore ouverte dont le temps écoulé dépasse le seuil', function (): void {
    $long = DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-31 09:30'));

    expect(($this->anomaly)($long))->toBe('long_break');
    Carbon::setTestNow('2026-10-31 10:00:00');
    expect(($this->anomaly)($long))->toBeNull();
});

it('suit le seuil paramétré', function (): void {
    $break = DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-31 09:00'), ($this->at)('2026-10-31 09:45'));

    expect(($this->anomaly)($break))->toBeNull();
    config(['mobile.driver.long_break_minutes' => 30]);
    expect(($this->anomaly)($break))->toBe('long_break');
});

it('ne signale plus une activité corrigée au back-office : elle a été relue', function (): void {
    $break = DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-30 09:00'));
    expect(($this->anomaly)($break))->toBe('open_overnight');

    $row = ($this->api)()->patchJson("/api/v1/driver-activities/{$break->id}", [
        'startedAt' => '2026-10-30T09:00:00+00:00', 'endedAt' => '2026-10-30T14:00:00+00:00', 'reason' => 'Oubli : pause longue confirmée',
    ])->assertOk()->json('data');

    expect($row['anomaly'])->toBeNull()->and(($this->anomaly)($break))->toBeNull();
});

it('l’attente : signalée si elle reste ouverte la nuit, jamais pour sa seule durée', function (): void {
    $forgotten = DriverActivities::make($this->driver, 'waiting', ($this->at)('2026-10-30 16:00'));
    $long = DriverActivities::make($this->driver, 'waiting', ($this->at)('2026-10-29 08:00'), ($this->at)('2026-10-29 13:00'));

    expect(($this->anomaly)($forgotten))->toBe('open_overnight')->and(($this->anomaly)($long))->toBeNull();
    $forgotten->delete();
    $open = DriverActivities::make($this->driver, 'waiting', ($this->at)('2026-10-31 08:00'));
    expect(($this->anomaly)($open))->toBeNull();
});

it('ne signale pas un service, même ouvert depuis la veille : le service de nuit est normal', function (): void {
    $work = DriverActivities::make($this->driver, 'work', ($this->at)('2026-10-30 20:00'));

    expect(($this->anomaly)($work))->toBeNull();
});

it('compte les anomalies par jour, dans le résumé', function (): void {
    DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-30 09:00'), ($this->at)('2026-10-30 12:00'));
    DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-30 14:00'), ($this->at)('2026-10-30 14:20'));
    DriverActivities::make($this->driver, 'waiting', ($this->at)('2026-10-30 16:00'));

    $days = collect(($this->api)()->getJson("/api/v1/drivers/{$this->driver->id}/activities?from=2026-10-30&to=2026-10-31")->assertOk()->json('data.days'))->keyBy('date');

    expect($days['2026-10-30']['anomalyCount'])->toBe(2)->and($days['2026-10-31']['anomalyCount'])->toBe(0);
});

it('n’écrit jamais rien : consulter une anomalie ne ferme ni ne corrige l’activité', function (): void {
    $break = DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-30 09:00'));
    $columns = ['ended_at', 'ended_at_device', 'source', 'version', 'corrected_at'];
    $before = $break->fresh()->only($columns);

    expect(($this->anomaly)($break))->toBe('open_overnight')
        ->and($break->fresh()->only($columns))->toBe($before);
});

it('sert l’anomalie et le seuil à l’appareil', function (): void {
    config(['mobile.driver.long_break_minutes' => 90]);
    DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-30 09:00'));

    $data = $this->withHeaders(MobileUsers::headers($this, 'chauffeur@depot.test'))->getJson('/api/v1/mobile/sync/bootstrap?scope=driver')->assertOk()->json();

    expect($data['referentials']['settings']['anomalies'])->toBe(['longBreakMinutes' => 90])
        ->and(collect($data['entities']['driverActivities'])->sole()['anomaly'])->toBe('open_overnight');
});
