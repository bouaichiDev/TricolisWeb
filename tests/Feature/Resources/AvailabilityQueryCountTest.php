<?php

use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Services\Availability;
use App\Modules\Tours\Enums\TourStatus;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Tests\Support\AvailabilityFixtures as A;
use Tests\Support\EligibilityFixtures as F;

// Pire cas : 30 chauffeurs, chacun avec une indisponibilité (motif) et équipier d'une autre tournée, dont un chauffeur principal.
it('checks 30 drivers in 3 queries with the timezone given and 4 without', function (): void {
    $this->seed();
    $organization = authOrganization();
    $crewTour = F::tour($organization, ['status' => TourStatus::PLANNED, 'planned_start_at' => '2026-12-15 08:00:00', 'planned_end_at' => '2026-12-15 12:00:00']);
    $mainTour = F::tour($organization, ['status' => TourStatus::PLANNED, 'planned_start_at' => '2026-12-15 08:00:00', 'planned_end_at' => '2026-12-15 12:00:00']);
    $drivers = collect(range(1, 30))->map(fn () => F::person($organization));
    foreach ($drivers as $driver) {
        F::crew($crewTour, $driver);
        A::unavailable($organization, $driver, '2026-12-15 09:00:00', '2026-12-15 10:00:00');
        A::slot($organization, $driver, 2, '07:00', '17:00');
    }
    $mainTour->update(['driver_id' => $drivers[0]->id]);
    $from = CarbonImmutable::parse('2026-12-15 08:30', 'Europe/Paris');
    $to = $from->addHours(2);
    $count = function (?string $timezone) use ($drivers, $from, $to): array {
        DB::flushQueryLog();
        DB::enableQueryLog();
        $results = app(Availability::class)->checkMany(ResourceType::Driver, $drivers, $from, $to, null, $timezone);

        return [count(DB::getQueryLog()), $results];
    };

    [$withTimezone, $results] = $count('Europe/Paris');
    [$without] = $count(null);

    expect($withTimezone)->toBe(3)->and($without)->toBe(4)
        ->and(collect($results[$drivers[0]->id]->conflicts)->pluck('kind')->sort()->values()->all())->toBe(['busy', 'busy', 'unavailable'])
        ->and(collect($results[$drivers[1]->id]->conflicts)->pluck('kind')->sort()->values()->all())->toBe(['busy', 'unavailable'])
        ->and($results[$drivers[1]->id]->conflicts[1]['label'])->not->toBe('');
});
