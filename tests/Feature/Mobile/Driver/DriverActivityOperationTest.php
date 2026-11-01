<?php

use App\Modules\Drivers\Models\Driver;
use App\Modules\Drivers\Models\DriverActivity;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Tests\Support\DriverActivities;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;

/**
 * `driver.activity.start` / `driver.activity.end` : le chauffeur déclare, hors
 * ligne, son service, ses pauses et ses attentes. Rejeu sans doublon,
 * chevauchement refusé, heures de l'appareil retenues seulement si elles sont
 * plausibles.
 */
beforeEach(function (): void {
    $this->seed();
    Carbon::setTestNow('2026-10-31 12:00:00');
    $this->s = DriverLoading::scenario();
    $this->push = fn (array $operations, string $email = 'chauffeur@depot.test'): array => $this->withHeaders(MobileUsers::headers($this, $email))
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
    $this->at = fn (int $minutes): string => now()->addMinutes($minutes)->toIso8601String();
    $this->start = fn (string $type, int $minutes, ?string $id = null, array $extra = []): array => DriverActivities::operation(
        'driver.activity.start', ($this->at)($minutes), ['activityId' => $id ?? (string) Str::uuid(), 'type' => $type, ...$extra]);
    $this->end = fn (string $id, int $minutes): array => DriverActivities::operation('driver.activity.end', ($this->at)($minutes), ['activityId' => $id]);
});

it('déclare une pause puis sa fin, aux heures de l’appareil ; le rejeu ne change rien', function (): void {
    $id = (string) Str::uuid();
    [$start] = ($this->push)([($this->start)('break', -30, $id)]);
    [$again] = ($this->push)([($this->start)('break', -20, $id)]);
    [$end] = ($this->push)([($this->end)($id, -5)]);
    [$endAgain] = ($this->push)([($this->end)($id, -1)]);

    expect($start['result'])->toBe('accepted')
        ->and($start['data'])->toMatchArray(['activityId' => $id, 'type' => 'break', 'endedAt' => null, 'timeSource' => 'device', 'source' => 'device', 'corrected' => false])
        ->and($again['result'])->toBe('accepted')->and($again['data']['startedAtDevice'])->toBe($start['data']['startedAtDevice'])
        ->and($end['data'])->toMatchArray(['durationMinutes' => 25, 'timeSource' => 'device', 'officialEnd' => '2026-10-31T11:55:00+00:00'])
        ->and($endAgain['result'])->toBe('accepted')->and($endAgain['data']['endedAtDevice'])->toBe($end['data']['endedAtDevice'])
        ->and(DriverActivity::count())->toBe(1)
        ->and(DriverActivity::sole()->driver_id)->toBe($this->s->driver->id);
});

it('rattache une activité à une tournée du chauffeur, jamais à celle d’un autre', function (): void {
    [$mine] = ($this->push)([($this->start)('waiting', -10, null, ['tourId' => $this->s->tour->id])]);
    [$theirs] = ($this->push)([($this->start)('work', -10, null, ['tourId' => $this->s->other->id])]);

    expect($mine['data']['tourId'])->toBe($this->s->tour->id)
        ->and($theirs['code'])->toBe('not_found')->and(DriverActivity::count())->toBe(1);
});

it('refuse un chevauchement', function (array $first, array $second): void {
    ($this->push)(array_map(fn (array $op): array => ($this->start)(...$op), $first));
    [$result] = ($this->push)([($this->start)(...$second)]);

    expect($result['result'])->toBe('rejected')->and($result['code'])->toBe('invalid')
        ->and($result['message'])->not->toBeEmpty();
})->with([
    'deux pauses ouvertes' => [[['break', -30]], ['break', -10]],
    'une pause pendant une attente' => [[['waiting', -30]], ['break', -10]],
    'deux services ouverts' => [[['work', -120]], ['work', -10]],
]);

it('accepte aux heures de l’appareil l’activité qui suit une pause close, et un service pendant cette pause', function (): void {
    $id = (string) Str::uuid();
    ($this->push)([($this->start)('break', -60, $id), ($this->end)($id, -30)]);

    [$after] = ($this->push)([($this->start)('waiting', -30)]);
    [$work] = ($this->push)([($this->start)('work', -50)]);

    expect($after['data']['timeSource'])->toBe('device')->and($work['data']['timeSource'])->toBe('device');
});

it('accepte une pause pendant le service', function (): void {
    [$work] = ($this->push)([($this->start)('work', -120)]);
    [$break] = ($this->push)([($this->start)('break', -10)]);

    expect($work['result'])->toBe('accepted')->and($break['result'])->toBe('accepted');
});

it('retient les heures serveur quand l’horloge de l’appareil est fausse', function (int $start, int $end): void {
    $id = (string) Str::uuid();
    ($this->push)([($this->start)('break', $start, $id)]);
    [$result] = ($this->push)([($this->end)($id, $end)]);

    expect($result['result'])->toBe('accepted')
        ->and($result['data'])->toMatchArray(['timeSource' => 'server', 'durationMinutes' => 0])
        ->and($result['data']['endedAtDevice'])->not->toBeNull();
})->with([
    'fin avant le début' => [-10, -40],
    'appareil en avance' => [-10, 180],
    'durée invraisemblable' => [-1200, 0],
]);

it('ne termine pas l’activité d’un autre chauffeur', function (): void {
    $theirs = DriverActivities::make(Driver::findOrFail($this->s->other->driver_id), 'break', now()->subMinutes(20));

    [$result] = ($this->push)([($this->end)($theirs->client_reference, -1)]);

    expect($result['code'])->toBe('not_found')->and($theirs->fresh()->ended_at)->toBeNull();
});

it('refuse les activités d’un compte qui n’est pas chauffeur, et un type inconnu', function (): void {
    [$agent] = ($this->push)([($this->start)('break', -10)], 'agent@depot.test');
    [$unknown] = ($this->push)([($this->start)('nap', -10)]);

    expect($agent['code'])->toBe('forbidden')->and($unknown['code'])->toBe('invalid')
        ->and(DriverActivity::count())->toBe(0);
});
