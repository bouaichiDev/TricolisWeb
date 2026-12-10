<?php

use App\Modules\Resources\Services\TourWindow;
use Tests\Support\EligibilityFixtures as F;

beforeEach(function (): void {
    $this->seed();
    $this->organization = authOrganization(); // Europe/Paris : UTC+1 en décembre
});

it('reads the planned hours as wall-clock times of the organization', function (): void {
    $tour = F::tour($this->organization, ['planned_start_at' => '2026-12-15 08:00:00', 'planned_end_at' => '2026-12-15 16:30:00']);

    [$start, $end] = TourWindow::of($tour);

    expect($start->format('Y-m-d H:i P'))->toBe('2026-12-15 08:00 +01:00')
        ->and($end->format('Y-m-d H:i P'))->toBe('2026-12-15 16:30 +01:00')
        ->and($start->utc()->format('H:i'))->toBe('07:00');
});

it('covers the whole day without planned hours', function (): void {
    [$start, $end] = TourWindow::of(F::tour($this->organization, ['planned_start_at' => null, 'planned_end_at' => null]));

    expect($start->format('Y-m-d H:i P'))->toBe('2026-12-15 00:00 +01:00')
        ->and($end->format('Y-m-d H:i P'))->toBe('2026-12-16 00:00 +01:00');
});

it('ends the next day when the end is not after the start', function (string $end, string $expected): void {
    $tour = F::tour($this->organization, ['planned_start_at' => '2026-12-15 22:00:00', 'planned_end_at' => $end]);

    [$start, $stop] = TourWindow::of($tour);

    expect($start->format('Y-m-d H:i'))->toBe('2026-12-15 22:00')
        ->and($stop->format('Y-m-d H:i'))->toBe($expected);
})->with(['crossing midnight' => ['2026-12-15 06:00:00', '2026-12-16 06:00'], 'equal' => ['2026-12-15 22:00:00', '2026-12-16 22:00']]);
