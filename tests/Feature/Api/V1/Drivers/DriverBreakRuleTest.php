<?php

use Illuminate\Support\Carbon;
use Tests\Support\DriverActivities;
use Tests\Support\DriverLoading;

/**
 * La règle de pause opérationnelle et provisoire (45 min après 4 h) : le compteur
 * repart après une pause complète, les pauses plus courtes sont comptées à part et
 * déduites, l'attente reste du travail. Une pause encore ouverte n'est pas complète.
 */
beforeEach(function (): void {
    $this->seed();
    Carbon::setTestNow('2026-10-31 18:00:00');
    $this->s = DriverLoading::scenario();
    $this->driver = $this->s->driver;
    $this->at = fn (string $time): Carbon => Carbon::parse($time);
    $this->api = fn () => $this->actingAs(authUser(), 'sanctum')->withHeaders(['X-Organization-Id' => $this->s->org->id]);
    $this->day = fn (string $date): array => collect(($this->api)()->getJson("/api/v1/drivers/{$this->driver->id}/activities?from={$date}&to={$date}")->assertOk()->json('data.days'))->sole();
});

it('compte à part les pauses courtes : celles du compteur dans la règle, toutes dans le jour', function (): void {
    DriverActivities::make($this->driver, 'work', ($this->at)('2026-10-31 06:00'), ($this->at)('2026-10-31 13:00'));
    // Avant la pause complète : hors du compteur, mais bien une pause courte du jour.
    DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-31 07:00'), ($this->at)('2026-10-31 07:20'));
    DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-31 09:00'), ($this->at)('2026-10-31 09:45'));
    DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-31 10:30'), ($this->at)('2026-10-31 10:40'));
    DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-31 11:00'), ($this->at)('2026-10-31 11:05'));

    $day = ($this->day)('2026-10-31');

    // Compteur : 09 h 45 → 13 h 00 = 195 min, moins 15 min de pauses courtes.
    expect($day['breakRule'])->toMatchArray(['workedWithoutBreakMinutes' => 180, 'shortBreakMinutes' => 15, 'due' => false])
        ->and($day['shortBreakMinutes'])->toBe(35)
        ->and($day['minutes']['break'])->toBe(80);
});

it('ne remet pas le compteur à zéro avec une pause courte, même répétée', function (): void {
    DriverActivities::make($this->driver, 'work', ($this->at)('2026-10-31 06:00'), ($this->at)('2026-10-31 11:00'));
    DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-31 07:00'), ($this->at)('2026-10-31 07:30'));
    DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-31 09:00'), ($this->at)('2026-10-31 09:30'));

    expect(($this->day)('2026-10-31')['breakRule'])->toMatchArray(['workedWithoutBreakMinutes' => 240, 'shortBreakMinutes' => 60, 'due' => true]);
});

it('compte l’attente comme du travail, et elle ne remet rien à zéro', function (): void {
    DriverActivities::make($this->driver, 'work', ($this->at)('2026-10-31 06:00'), ($this->at)('2026-10-31 10:00'));
    DriverActivities::make($this->driver, 'waiting', ($this->at)('2026-10-31 07:00'), ($this->at)('2026-10-31 08:00'));

    expect(($this->day)('2026-10-31')['breakRule'])->toMatchArray(['workedWithoutBreakMinutes' => 240, 'shortBreakMinutes' => 0, 'due' => true]);
});

it('une pause ouverte toute la nuit ne remet rien à zéro tant qu’elle court, et ne compte pas comme courte', function (): void {
    Carbon::setTestNow('2026-10-31 08:00:00');
    DriverActivities::make($this->driver, 'work', ($this->at)('2026-10-30 18:00'));
    DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-30 21:00'));

    $day = ($this->day)('2026-10-30');

    // Service : 14 h ; pause en cours : 11 h. Les 3 h travaillées restent au compteur, rien n'est effacé.
    expect($day['breakRule'])->toMatchArray(['workedWithoutBreakMinutes' => 180, 'shortBreakMinutes' => 0, 'due' => false])
        ->and($day['shortBreakMinutes'])->toBe(0);
});

it('garde le compteur de la pause complète précédente tant qu’une nouvelle pause reste ouverte', function (): void {
    Carbon::setTestNow('2026-10-31 08:00:00');
    DriverActivities::make($this->driver, 'work', ($this->at)('2026-10-30 18:00'));
    DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-30 19:00'), ($this->at)('2026-10-30 19:45'));
    DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-30 21:45'));

    // Depuis 19 h 45 : 12 h 15 de service, moins 10 h 15 de pause en cours = 2 h.
    expect(($this->day)('2026-10-30')['breakRule'])->toMatchArray(['workedWithoutBreakMinutes' => 120, 'due' => false]);
});

it('une fois close, une pause anormalement longue remet le compteur à zéro : la correction tranchera', function (): void {
    DriverActivities::make($this->driver, 'work', ($this->at)('2026-10-31 06:00'), ($this->at)('2026-10-31 14:00'));
    $break = DriverActivities::make($this->driver, 'break', ($this->at)('2026-10-31 09:00'), ($this->at)('2026-10-31 13:00'));

    expect(($this->day)('2026-10-31')['breakRule'])->toMatchArray(['workedWithoutBreakMinutes' => 60, 'due' => false]);

    // La correction motivée ramène la pause à sa vraie durée : plus de remise à zéro.
    ($this->api)()->patchJson("/api/v1/driver-activities/{$break->id}", [
        'startedAt' => '2026-10-31T09:00:00+00:00', 'endedAt' => '2026-10-31T09:20:00+00:00', 'reason' => 'Fin de pause oubliée',
    ])->assertOk();

    expect(($this->day)('2026-10-31')['breakRule'])->toMatchArray(['workedWithoutBreakMinutes' => 460, 'shortBreakMinutes' => 20, 'due' => true]);
});
