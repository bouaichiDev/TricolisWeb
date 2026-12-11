<?php

use App\Modules\Planning\DTOs\RouteLeg;
use App\Modules\Planning\Schedule\ScheduleInput;
use App\Modules\Planning\Schedule\SchedulePoint;
use App\Modules\Planning\Schedule\ScheduleRun;
use App\Modules\Planning\Schedule\ScheduleStop;
use App\Modules\Planning\Schedule\TourScheduleCalculator;
use Carbon\CarbonImmutable;

/**
 * Le moteur d'horaire seul, sans base ni réseau : il accepte un point d'arrivée
 * distinct du départ (le modèle n'en porte pas encore, la tournée revient au dépôt).
 */
function scheduleInput(SchedulePoint $start, SchedulePoint $end, ?CarbonImmutable $departure): ScheduleInput
{
    return new ScheduleInput(
        tourId: 'T1', organizationId: 'O1', timezone: 'Europe/Paris',
        departure: $departure, plannedEnd: null, start: $start, end: $end,
        stops: [new ScheduleStop('S1', 1, 'pending', new SchedulePoint('Client', 48.9, 2.4), 600, null, null)],
        vehicleId: null, capacity: ['weightKg' => null, 'volumeM3' => null], load: ['weightKg' => null, 'volumeM3' => null],
        breakAfterSeconds: 14400, breakSeconds: 2700,
    );
}

it('termine la tournée au point d’arrivée fourni, distinct du départ', function (): void {
    $input = scheduleInput(
        new SchedulePoint('Dépôt nord', 48.95, 2.35),
        new SchedulePoint('Dépôt sud', 48.70, 2.35),
        CarbonImmutable::parse('2026-11-10 07:00:00', 'Europe/Paris'),
    );

    $schedule = (new TourScheduleCalculator)->calculate($input, [new RouteLeg(5000, 600), new RouteLeg(25000, 1800)]);

    expect($schedule['start'])->toMatchArray(['name' => 'Dépôt nord', 'departureAt' => '2026-11-10T07:00:00+01:00'])
        ->and($schedule['end'])->toMatchArray(['name' => 'Dépôt sud', 'lat' => 48.70, 'arrivalAt' => '2026-11-10T07:50:00+01:00'])
        ->and($schedule['summary']['distanceMeters'])->toBe(30000);
});

it('additionne les durées sans heure de départ, sans annoncer d’heure', function (): void {
    $input = scheduleInput(new SchedulePoint('Dépôt', 48.95, 2.35), new SchedulePoint('Dépôt', 48.95, 2.35), null);

    $schedule = (new TourScheduleCalculator)->calculate($input, [new RouteLeg(5000, 600), new RouteLeg(5000, 600)]);

    expect($schedule['stops'][0]['arrivalAt'])->toBeNull()
        ->and($schedule['summary']['drivingSeconds'])->toBe(1200)
        ->and($schedule['summary']['complete'])->toBeFalse()
        ->and(collect($schedule['alerts'])->pluck('code')->all())->toContain('missing_planned_start');
});

it('répercute une pause sur le départ du tronçon et sur le retard de début de prestation', function (): void {
    $depot = new SchedulePoint('Dépôt', 48.95, 2.35);
    $departure = CarbonImmutable::parse('2026-11-10 07:00:00', 'Europe/Paris');
    $run = new ScheduleRun(scheduleInput($depot, $depot, $departure));
    $run->drive(new RouteLeg(10000, 13800));
    $stop = new ScheduleStop('S1', 1, 'pending', $depot, 900, null, $departure->addHours(4));
    $row = $run->serve($stop);

    expect($row)->toMatchArray([
        'arrivalAt' => '2026-11-10T10:50:00+01:00',
        'serviceStartAt' => '2026-11-10T11:35:00+01:00',
        'departureAt' => '2026-11-10T11:50:00+01:00',
        'late' => true,
        'latenessSeconds' => 2100,
    ])->and($run->breaks[0])->toMatchArray([
        'atStopId' => 'S1',
        'before' => 'service',
        'workBeforeSeconds' => 13800,
        'workLimitSeconds' => 14400,
        'seconds' => 2700,
    ])->and($run->drive(new RouteLeg(5000, 600))['departureAt'])->toBe('2026-11-10T11:50:00+01:00');
});

it('fait de l’empreinte un résumé des seules entrées', function (): void {
    $departure = CarbonImmutable::parse('2026-11-10 07:00:00', 'Europe/Paris');
    $a = scheduleInput(new SchedulePoint('A', 48.95, 2.35), new SchedulePoint('A', 48.95, 2.35), $departure);
    $b = scheduleInput(new SchedulePoint('A', 48.95, 2.35), new SchedulePoint('A', 48.95, 2.35), $departure->addMinutes(30));

    expect($a->hash())->toBe(scheduleInput(new SchedulePoint('A', 48.95, 2.35), new SchedulePoint('A', 48.95, 2.35), $departure)->hash())
        ->and($a->hash())->not->toBe($b->hash());
});
