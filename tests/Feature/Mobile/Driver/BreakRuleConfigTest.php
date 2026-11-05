<?php

use App\Modules\Drivers\Models\DriverActivity;
use App\Modules\Drivers\Services\BreakRule;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Carbon;
use Tests\Support\DriverActivities;
use Tests\Support\DriverLoading;

/**
 * La règle de pause se règle en configuration, et rien d'autre : le serveur calcule avec, et il la sert. Le même réglage arrive à
 * l'appareil, qui calcule pareil hors ligne (`mobile/src/driver/__tests__/activityRules.test.ts`). Ce n'est pas une validation légale.
 */
beforeEach(function (): void {
    $this->seed();
    Carbon::setTestNow('2026-10-31 12:00:00');
    $this->s = DriverLoading::scenario();
    $this->work = DriverActivities::make($this->s->driver, 'work', Carbon::parse('2026-10-31 09:00'));
    $this->rule = fn () => BreakRule::evaluate(new Collection(DriverActivity::where('driver_id', $this->s->driver->id)->get()->all()));
});

afterEach(function (): void {
    Carbon::setTestNow();
});

it('change le calcul du serveur quand la configuration change', function (): void {
    // Trois heures de service : rien de dû avec la règle par défaut.
    expect(($this->rule)())->toMatchArray(['afterMinutes' => 240, 'durationMinutes' => 45, 'due' => false]);

    config(['mobile.breaks.after_minutes' => 120, 'mobile.breaks.duration_minutes' => 20]);

    expect(($this->rule)())->toMatchArray(['afterMinutes' => 120, 'durationMinutes' => 20, 'due' => true]);
});

it('compte une pause selon la durée configurée', function (): void {
    DriverActivities::make($this->s->driver, 'break', Carbon::parse('2026-10-31 10:00'), Carbon::parse('2026-10-31 10:30'));
    config(['mobile.breaks.after_minutes' => 60]);

    // 30 min sont trop courtes pour remettre à zéro une règle de 45 min, assez pour une règle de 20 min.
    expect(($this->rule)()['shortBreakMinutes'])->toBe(30);

    config(['mobile.breaks.duration_minutes' => 20]);

    expect(($this->rule)()['shortBreakMinutes'])->toBe(0)->and(($this->rule)()['workedWithoutBreakMinutes'])->toBe(90);
});

it('n’emploie aucun mot de conformité dans ce qu’elle sert', function (): void {
    $served = json_encode(($this->rule)(), JSON_THROW_ON_ERROR);

    expect(mb_strtolower($served))->not->toContain('légal')->not->toContain('conforme')->not->toContain('obligatoire');
});
