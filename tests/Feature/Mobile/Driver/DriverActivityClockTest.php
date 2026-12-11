<?php

use App\Modules\Drivers\Models\DriverActivity;
use App\Modules\Tours\Enums\TourStatus;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Tests\Support\DriverActivities;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;

/**
 * L'horloge du téléphone : une heure qui tombe dans une activité close ne fait
 * plus perdre la déclaration (heures serveur) ; `sentAtDevice` donne l'écart de
 * l'horloge, et les heures officielles sont alors celles de l'appareil
 * corrigées ; une heure trop ancienne cède la place à l'heure serveur.
 */
beforeEach(function (): void {
    $this->seed();
    Carbon::setTestNow('2026-10-31 12:00:00');
    $this->s = DriverLoading::scenario();
    $this->push = fn (array $operations, array $body = []): array => $this->withHeaders(MobileUsers::headers($this, 'chauffeur@depot.test'))
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations, ...$body])->assertOk()->json('results');
    $this->at = fn (int $minutes): string => now()->addMinutes($minutes)->toIso8601String();
    $this->start = fn (string $type, int $minutes, ?string $id = null): array => DriverActivities::operation('driver.activity.start', ($this->at)($minutes), ['activityId' => $id ?? (string) Str::uuid(), 'type' => $type]);
    $this->end = fn (string $id, int $minutes): array => DriverActivities::operation('driver.activity.end', ($this->at)($minutes), ['activityId' => $id]);
    $this->sent = fn (int $minutes): array => ['sentAtDevice' => ($this->at)($minutes)];
});

it('applique aux heures serveur une activité dont l’heure tombe dans une activité close', function (): void {
    DriverActivities::make($this->s->driver, 'break', now()->subMinutes(60), now()->subMinutes(30));
    $id = (string) Str::uuid();

    [$result] = ($this->push)([($this->start)('waiting', -45, $id)]);
    Carbon::setTestNow(now()->addMinutes(10));
    [$ended] = ($this->push)([($this->end)($id, -40)]);

    expect($result['result'])->toBe('accepted')
        ->and($result['data'])->toMatchArray(['timeSource' => 'server', 'officialStart' => '2026-10-31T12:00:00+00:00', 'startedAtDevice' => '2026-10-31T11:15:00+00:00'])
        ->and($ended['data'])->toMatchArray(['timeSource' => 'server', 'officialEnd' => '2026-10-31T12:10:00+00:00', 'durationMinutes' => 10]);
});

it('refuse quand l’heure serveur tombe elle aussi dans une activité close', function (): void {
    DriverActivities::make($this->s->driver, 'break', now()->subMinutes(10), now()->addMinutes(3));

    [$result] = ($this->push)([($this->start)('waiting', -5)]);

    expect($result)->toMatchArray(['result' => 'rejected', 'code' => 'invalid'])->and(DriverActivity::count())->toBe(1);
});

it('refuse toujours une activité ouverte qui gêne, quelle que soit l’heure', function (): void {
    DriverActivities::make($this->s->driver, 'break', now()->subMinutes(10));

    [$result] = ($this->push)([($this->start)('waiting', -60)]);

    expect($result)->toMatchArray(['result' => 'rejected', 'code' => 'invalid']);
});

it('corrige les heures d’une horloge en retard, début et fin', function (): void {
    $id = (string) Str::uuid();

    // L'appareil a 1 h de retard : il croit commencer à 10:50, il est 11:50 ; il envoie à 12:00 en croyant qu'il est 11:00.
    [$start] = ($this->push)([($this->start)('break', -70, $id)], ($this->sent)(-60));
    [$end] = ($this->push)([($this->end)($id, -65)], ($this->sent)(-60));

    expect($start['data'])->toMatchArray([
        'timeSource' => 'device_corrected', 'officialStart' => '2026-10-31T11:50:00+00:00', 'startedAtDevice' => '2026-10-31T10:50:00+00:00', 'clockOffsetSeconds' => 3600,
    ])->and($end['data'])->toMatchArray([
        'timeSource' => 'device_corrected', 'officialEnd' => '2026-10-31T11:55:00+00:00', 'durationMinutes' => 5, 'clockOffsetSeconds' => 3600,
    ]);
});

it('corrige les heures d’une horloge en avance', function (): void {
    [$start] = ($this->push)([($this->start)('break', 50)], ($this->sent)(60));

    expect($start['data'])->toMatchArray(['timeSource' => 'device_corrected', 'officialStart' => '2026-10-31T11:50:00+00:00', 'clockOffsetSeconds' => -3600]);
});

it('ne garde pas un écart dans la tolérance : heures de l’appareil, sans correction', function (): void {
    [$start] = ($this->push)([($this->start)('break', -10)], ($this->sent)(-3));

    expect($start['data'])->toMatchArray(['timeSource' => 'device', 'officialStart' => '2026-10-31T11:50:00+00:00', 'clockOffsetSeconds' => null]);
});

it('continue de fonctionner pour un ancien client, sans le champ', function (): void {
    [$start] = ($this->push)([($this->start)('break', -10)]);

    expect($start['data'])->toMatchArray(['timeSource' => 'device', 'clockOffsetSeconds' => null]);
});

it('ignore un `sentAtDevice` invraisemblable, refuse un champ qui n’est pas une date', function (): void {
    [$old] = ($this->push)([($this->start)('break', -10)], ['sentAtDevice' => '1970-01-01T00:00:00Z']);

    $this->withHeaders(MobileUsers::headers($this, 'chauffeur@depot.test'))->postJson('/api/v1/mobile/sync/operations', [
        'protocol' => 1, 'operations' => [($this->start)('work', -10)], 'sentAtDevice' => 'hier',
    ])->assertUnprocessable();

    expect($old['data'])->toMatchArray(['timeSource' => 'device', 'clockOffsetSeconds' => null]);
});

it('ne croit pas un `clockOffsetSeconds` envoyé par le client', function (): void {
    [$start] = ($this->push)([[...($this->start)('break', -10), 'clockOffsetSeconds' => 7200]]);

    expect($start['data'])->toMatchArray(['timeSource' => 'device', 'clockOffsetSeconds' => null]);
});

it('écarte les heures de l’appareil si l’horloge a changé pendant l’activité', function (): void {
    $id = (string) Str::uuid();
    ($this->push)([($this->start)('break', -70, $id)], ($this->sent)(-60));

    [$end] = ($this->push)([($this->end)($id, -5)], ($this->sent)(0));

    expect($end['data'])->toMatchArray(['timeSource' => 'server']);
});

it('prend les heures serveur pour une heure de l’appareil plus ancienne que `max_offline_days`', function (): void {
    config(['mobile.driver.max_offline_days' => 3]);

    [$old] = ($this->push)([($this->start)('break', -60 * 24 * 4)]);
    [$fresh] = ($this->push)([($this->start)('work', -60 * 24 * 2)]);

    expect($old['data'])->toMatchArray(['timeSource' => 'server', 'officialStart' => '2026-10-31T12:00:00+00:00'])
        ->and($fresh['data']['timeSource'])->toBe('device');
});

it('rattache une activité à une tournée terminée du chauffeur : elle n’est qu’un contexte', function (): void {
    $this->s->tour->update(['status' => TourStatus::COMPLETED]);

    [$start] = ($this->push)([DriverActivities::operation('driver.activity.start', ($this->at)(-5), ['activityId' => (string) Str::uuid(), 'type' => 'waiting', 'tourId' => $this->s->tour->id])]);

    expect($start['result'])->toBe('accepted')->and($start['data']['tourId'])->toBe($this->s->tour->id);
});

it('ne plante pas sur un `sentAtDevice` qui n’est pas une chaîne', function (): void {
    $status = $this->withHeaders(MobileUsers::headers($this, 'chauffeur@depot.test'))->postJson('/api/v1/mobile/sync/operations', [
        'protocol' => 1, 'operations' => [($this->start)('break', -10)], 'sentAtDevice' => 20261031,
    ])->getStatusCode();

    expect($status)->toBeIn([200, 422]);
});
