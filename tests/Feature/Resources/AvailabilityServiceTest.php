<?php

use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Services\Availability;
use App\Modules\Resources\Services\TourWindow;
use App\Modules\Types\Models\TypeItem;
use Carbon\CarbonImmutable;
use Tests\Support\AvailabilityFixtures as A;
use Tests\Support\EligibilityFixtures as F;
use Tests\Support\UnavailabilityFixtures;

// Mardi 2026-12-15, organisation en Europe/Paris (UTC+1) ; le 14 est un lundi.
beforeEach(function (): void {
    $this->seed();
    $this->organization = authOrganization();
    $this->vehicle = F::vehicle($this->organization);
    $this->check = fn (CarbonImmutable $from, CarbonImmutable $to, ?string $ignore = null, ?ResourceType $type = null, $resource = null) => app(Availability::class)
        ->check($type ?? ResourceType::Vehicle, $resource ?? $this->vehicle, $from, $to, $ignore);
    $this->at = fn (string $time, string $day = '2026-12-15') => CarbonImmutable::parse("$day $time", 'Europe/Paris');
});

it('is available without any work schedule', function (): void {
    $result = ($this->check)(($this->at)('03:00'), ($this->at)('23:00'));

    expect($result->available)->toBeTrue()->and($result->conflicts)->toBe([]);
});

it('flags the part outside a 07:00-17:00 slot', function (): void {
    A::slot($this->organization, $this->vehicle, 2, '07:00', '17:00');

    $result = ($this->check)(($this->at)('09:00'), ($this->at)('18:00'));

    expect($result->available)->toBeFalse()
        ->and($result->conflicts)->toBe([['kind' => 'outside_schedule', 'label' => 'hors horaires de travail', 'from' => '2026-12-15T17:00:00+01:00', 'to' => '2026-12-15T18:00:00+01:00']])
        ->and(($this->check)(($this->at)('08:00'), ($this->at)('17:00'))->available)->toBeTrue();
});

it('covers Tuesday 04:00 with the Monday 22:00-06:00 slot', function (): void {
    A::slot($this->organization, $this->vehicle, 1, '22:00', '06:00');

    expect(($this->check)(($this->at)('02:00'), ($this->at)('05:00'))->available)->toBeTrue()
        ->and(($this->check)(($this->at)('05:00'), ($this->at)('07:00'))->available)->toBeFalse();
});

it('ignores schedules that are not valid on the day', function (): void {
    A::slot($this->organization, $this->vehicle, 2, '07:00', '17:00', ['valid_to' => '2026-12-14']);

    expect(($this->check)(($this->at)('18:00'), ($this->at)('20:00'))->available)->toBeTrue();
});

it('stays available across the spring DST change in Zurich', function (): void {
    $this->organization->update(['timezone' => 'Europe/Zurich']);
    A::slot($this->organization, $this->vehicle, 7, '07:00', '17:00');
    $tour = F::tour($this->organization, ['tour_date' => '2026-03-29', 'planned_start_at' => '2026-03-29 08:00:00', 'planned_end_at' => '2026-03-29 16:00:00']);
    [$from, $to] = TourWindow::of($tour);

    expect(($this->check)($from, $to)->available)->toBeTrue()
        ->and(($this->check)($from, $to->setTime(17, 30))->available)->toBeFalse();
});

it('reports a non-cancelled unavailability with its reason name', function (): void {
    A::unavailable($this->organization, $this->vehicle, '2026-12-15 09:00:00', '2026-12-15 12:00:00');

    $result = ($this->check)(($this->at)('08:00'), ($this->at)('11:00'));

    expect($result->conflicts)->toBe([['kind' => 'unavailable', 'label' => TypeItem::find(UnavailabilityFixtures::reason($this->organization)->id)->name, 'from' => '2026-12-15T10:00:00+01:00', 'to' => '2026-12-15T11:00:00+01:00']])
        ->and(($this->check)(($this->at)('13:00'), ($this->at)('14:00'))->available)->toBeTrue();
});

it('ignores a cancelled unavailability and a touching one', function (): void {
    A::unavailable($this->organization, $this->vehicle, '2026-12-15 09:00:00', '2026-12-15 12:00:00', 'breakdown', ['cancelled_at' => now()]);
    A::unavailable($this->organization, $this->vehicle, '2026-12-15 12:00:00', '2026-12-15 14:00:00');

    expect(($this->check)(($this->at)('10:00'), ($this->at)('13:00'))->available)->toBeTrue();
});
