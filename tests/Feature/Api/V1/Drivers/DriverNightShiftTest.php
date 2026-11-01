<?php

use App\Modules\Orders\Models\OrderService;
use App\Modules\Tours\Models\ServiceExecution;
use App\Modules\Tours\Models\TourStop;
use Illuminate\Support\Carbon;
use Tests\Support\DriverActivities;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;

/**
 * Les résumés d'un service de nuit : une pause, une attente et une prestation
 * comptent au jour où commence le service qui les contient ; hors service, à
 * leur propre jour. La règle de pause s'évalue service par service. Ces cas
 * sont ceux que l'appareil reproduit à l'identique.
 */
beforeEach(function (): void {
    $this->seed();
    Carbon::setTestNow('2026-10-31 12:00:00');
    $this->s = DriverLoading::scenario();
    $this->s->org->update(['timezone' => 'Europe/Paris']);
    $this->at = fn (string $local): Carbon => Carbon::parse($local, 'Europe/Paris')->utc();
    $this->make = fn (string $type, string $start, ?string $end = null) => DriverActivities::make($this->s->driver, $type, ($this->at)($start), $end === null ? null : ($this->at)($end));
    $this->days = fn (string $from, string $to): array => $this->actingAs(authUser(), 'sanctum')->withHeaders(['X-Organization-Id' => $this->s->org->id])
        ->getJson("/api/v1/drivers/{$this->s->driver->id}/activities?from={$from}&to={$to}")->assertOk()->json('data');
});

it('compte au jour de la prise de service une pause prise après minuit', function (): void {
    ($this->make)('work', '2026-10-29 22:00', '2026-10-30 06:00');
    ($this->make)('break', '2026-10-30 01:00', '2026-10-30 01:45');

    $days = collect(($this->days)('2026-10-29', '2026-10-30')['days'])->keyBy('date');

    expect($days['2026-10-29'])->toMatchArray(['minutes' => ['work' => 480, 'break' => 45, 'waiting' => 0], 'serviceMinutes' => 0, 'drivingAndOtherMinutes' => 435, 'openActivities' => 0])
        ->and($days['2026-10-29']['breakRule'])->toBe(['afterMinutes' => 240, 'durationMinutes' => 45, 'workedWithoutBreakMinutes' => 255, 'due' => true, 'shortBreakMinutes' => 0])
        ->and($days['2026-10-30'])->toMatchArray(['minutes' => ['work' => 0, 'break' => 0, 'waiting' => 0], 'drivingAndOtherMinutes' => 0])
        ->and($days['2026-10-30']['breakRule'])->toMatchArray(['workedWithoutBreakMinutes' => 0, 'due' => false]);
});

it('tient la même répartition quelle que soit la période demandée, activités comprises', function (): void {
    ($this->make)('work', '2026-10-29 22:00', '2026-10-30 06:00');
    ($this->make)('break', '2026-10-30 01:00', '2026-10-30 01:45');

    $first = ($this->days)('2026-10-29', '2026-10-29');
    $second = ($this->days)('2026-10-30', '2026-10-30');

    expect($first['activities'])->toHaveCount(2)->and($first['days'][0]['minutes']['break'])->toBe(45)
        ->and($second['activities'])->toBe([])->and($second['days'][0]['minutes']['break'])->toBe(0);
});

it('compte à son propre jour une attente hors de tout service', function (): void {
    ($this->make)('work', '2026-10-28 22:00', '2026-10-29 02:00');
    ($this->make)('waiting', '2026-10-29 03:00', '2026-10-29 03:30');

    $days = collect(($this->days)('2026-10-28', '2026-10-29')['days'])->keyBy('date');

    expect($days['2026-10-28'])->toMatchArray(['minutes' => ['work' => 240, 'break' => 0, 'waiting' => 0], 'drivingAndOtherMinutes' => 240])
        ->and($days['2026-10-29'])->toMatchArray(['minutes' => ['work' => 0, 'break' => 0, 'waiting' => 30], 'drivingAndOtherMinutes' => 0])
        ->and($days['2026-10-29']['breakRule'])->toMatchArray(['workedWithoutBreakMinutes' => 0, 'due' => false]);
});

it('évalue la règle de pause service par service, le dernier du jour faisant foi', function (): void {
    Carbon::setTestNow(($this->at)('2026-10-30 15:00'));
    ($this->make)('work', '2026-10-30 06:00', '2026-10-30 11:00');
    ($this->make)('work', '2026-10-30 14:00');
    ($this->make)('break', '2026-10-30 14:30', '2026-10-30 14:40');

    $day = collect(($this->days)('2026-10-30', '2026-10-30')['days'])->sole();

    expect($day)->toMatchArray(['minutes' => ['work' => 360, 'break' => 10, 'waiting' => 0], 'drivingAndOtherMinutes' => 350, 'openActivities' => 1])
        ->and($day['breakRule'])->toBe(['afterMinutes' => 240, 'durationMinutes' => 45, 'workedWithoutBreakMinutes' => 50, 'due' => false, 'shortBreakMinutes' => 10])
        ->and(collect($day['breakRuleBySession'])->map(static fn (array $rule): array => [$rule['startedAt'], $rule['workedWithoutBreakMinutes'], $rule['due']])->all())->toBe([
            ['2026-10-30T05:00:00+00:00', 300, true], ['2026-10-30T13:00:00+00:00', 50, false],
        ]);
});

it('compte une prestation au jour du service qui la contient', function (): void {
    ($this->make)('work', '2026-10-29 22:00', '2026-10-30 06:00');
    $line = ($this->s->line)('B-1');
    ServiceExecution::create([
        'order_service_id' => OrderService::findOrFail($line->order_service_id)->id, 'tour_stop_id' => TourStop::where('tour_id', $this->s->tour->id)->firstOrFail()->id,
        'started_at' => ($this->at)('2026-10-30 01:10'), 'ended_at' => ($this->at)('2026-10-30 01:30'),
        'started_at_device' => ($this->at)('2026-10-30 01:10'), 'ended_at_device' => ($this->at)('2026-10-30 01:30'),
    ]);

    $days = collect(($this->days)('2026-10-29', '2026-10-30')['days'])->keyBy('date');

    expect($days['2026-10-29'])->toMatchArray(['serviceMinutes' => 20, 'drivingAndOtherMinutes' => 460])->and($days['2026-10-30']['serviceMinutes'])->toBe(0);
});

it('sert à l’appareil un service commencé avant la fenêtre, s’il y finit', function (): void {
    Carbon::setTestNow(($this->at)('2026-10-31 12:00'));
    $night = ($this->make)('work', '2026-10-29 22:00', '2026-10-30 06:00');

    $served = $this->withHeaders(MobileUsers::headers($this, 'chauffeur@depot.test'))->getJson('/api/v1/mobile/sync/bootstrap?scope=driver')->json('entities.driverActivities');

    expect(collect($served)->pluck('id')->all())->toContain($night->id);
});

it('compte au jour de l’appareil une activité envoyée bien plus tard, hors ligne', function (): void {
    DriverActivities::make($this->s->driver, 'work', ($this->at)('2026-10-29 08:00'), ($this->at)('2026-10-29 09:00'), [
        'started_at' => ($this->at)('2026-10-31 10:00'), 'ended_at' => ($this->at)('2026-10-31 10:00'),
    ]);

    $days = collect(($this->days)('2026-10-29', '2026-10-29')['days'])->keyBy('date');

    expect($days['2026-10-29']['minutes']['work'])->toBe(60);
});
