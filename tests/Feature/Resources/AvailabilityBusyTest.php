<?php

use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Services\Availability;
use App\Modules\Tours\Enums\TourStatus;
use Carbon\CarbonImmutable;
use Tests\Support\EligibilityFixtures as F;

beforeEach(function (): void {
    $this->seed();
    $this->organization = authOrganization();
    $this->vehicle = F::vehicle($this->organization);
    $this->other = F::tour($this->organization, ['vehicle_id' => $this->vehicle->id, 'status' => TourStatus::PLANNED, 'planned_start_at' => '2026-12-15 08:00:00', 'planned_end_at' => '2026-12-15 12:00:00']);
    $this->at = fn (string $time) => CarbonImmutable::parse("2026-12-15 $time", 'Europe/Paris');
    $this->check = fn (string $from, string $to, ?string $ignore = null, ?ResourceType $type = null, $resource = null) => app(Availability::class)
        ->check($type ?? ResourceType::Vehicle, $resource ?? $this->vehicle, ($this->at)($from), ($this->at)($to), $ignore);
});

it('is busy with the number of the other tour', function (): void {
    $result = ($this->check)('10:00', '14:00');

    expect($result->available)->toBeFalse()
        ->and($result->conflicts)->toBe([['kind' => 'busy', 'label' => $this->other->tour_number, 'from' => '2026-12-15T10:00:00+01:00', 'to' => '2026-12-15T12:00:00+01:00']]);
});

it('does not report the tour being edited', function (): void {
    expect(($this->check)('10:00', '14:00', $this->other->id)->available)->toBeTrue();
});

it('does not overlap a touching tour', function (): void {
    expect(($this->check)('12:00', '14:00')->available)->toBeTrue()
        ->and(($this->check)('06:00', '08:00')->available)->toBeTrue();
});

it('ignores a cancelled tour and counts a completed one', function (): void {
    $this->other->update(['status' => TourStatus::CANCELLED]);
    expect(($this->check)('10:00', '14:00')->available)->toBeTrue();

    $this->other->update(['status' => TourStatus::COMPLETED]);
    expect(($this->check)('10:00', '14:00')->available)->toBeFalse();
});

it('is busy as a crew member', function (): void {
    $person = F::person($this->organization, true);
    F::crew($this->other, $person);

    expect(($this->check)('10:00', '14:00', null, ResourceType::Driver, $person)->conflicts[0]['label'])->toBe($this->other->tour_number);
});

it('is busy as the main driver', function (): void {
    $person = F::person($this->organization);
    $this->other->update(['driver_id' => $person->id]);

    expect(($this->check)('10:00', '14:00', null, ResourceType::Driver, $person)->available)->toBeFalse();
});

it('is busy as a trailer or a handling equipment', function (): void {
    $trailer = F::trailer($this->organization, $this->other);
    $equipment = F::equipment($this->organization, $this->other);

    expect(($this->check)('10:00', '14:00', null, ResourceType::Trailer, $trailer)->available)->toBeFalse()
        ->and(($this->check)('10:00', '14:00', null, ResourceType::HandlingEquipment, $equipment)->available)->toBeFalse()
        ->and(($this->check)('13:00', '14:00', null, ResourceType::Trailer, $trailer)->available)->toBeTrue();
});

it('checks many resources in a bounded number of queries', function (): void {
    $vehicles = collect([$this->vehicle, F::vehicle($this->organization), F::vehicle($this->organization)]);
    DB::enableQueryLog();

    $results = app(Availability::class)->checkMany(ResourceType::Vehicle, $vehicles, ($this->at)('10:00'), ($this->at)('11:00'));

    expect(count(DB::getQueryLog()))->toBeLessThanOrEqual(5)
        ->and($results[$this->vehicle->id]->available)->toBeFalse()
        ->and($results[$vehicles[1]->id]->available)->toBeTrue();
});
