<?php

use App\Modules\Resources\Support\ValidityPeriod;
use Illuminate\Support\Carbon;

it('covers the last day inclusively and not the day after', function (): void {
    $period = ValidityPeriod::fromNullable('2026-01-01', '2026-01-31');

    expect($period->covers(Carbon::parse('2026-01-31 18:30')))->toBeTrue()
        ->and($period->covers(Carbon::parse('2026-01-01 00:00')))->toBeTrue()
        ->and($period->covers(Carbon::parse('2026-02-01')))->toBeFalse()
        ->and($period->covers(Carbon::parse('2025-12-31 23:59')))->toBeFalse();
});

it('treats null bounds as open-ended', function (): void {
    expect(ValidityPeriod::fromNullable(null, null)->covers(Carbon::parse('1999-05-05')))->toBeTrue()
        ->and(ValidityPeriod::fromNullable('2026-01-01', null)->covers(Carbon::parse('2090-01-01')))->toBeTrue()
        ->and(ValidityPeriod::fromNullable(null, '2026-01-01')->covers(Carbon::parse('2026-01-02')))->toBeFalse();
});

it('detects overlaps inclusively', function (): void {
    $a = ValidityPeriod::fromNullable('2026-01-01', '2026-01-05');

    expect($a->overlaps(ValidityPeriod::fromNullable('2026-01-05', '2026-01-09')))->toBeTrue()
        ->and($a->overlaps(ValidityPeriod::fromNullable('2026-01-06', '2026-01-09')))->toBeFalse()
        ->and(ValidityPeriod::fromNullable(null, null)->overlaps(ValidityPeriod::fromNullable(null, null)))->toBeTrue()
        ->and(ValidityPeriod::fromNullable(null, '2026-01-02')->overlaps(ValidityPeriod::fromNullable('2026-01-03', null)))->toBeFalse();
});

it('compares calendar dates in the argument own timezone', function (): void {
    $period = ValidityPeriod::fromNullable('2026-01-01', '2026-01-31');
    $utc = Carbon::parse('2026-01-31 23:00', 'UTC');
    $zurich = Carbon::parse('2026-02-01 00:30', 'Europe/Zurich');

    expect($utc->toDateString())->toBe('2026-01-31')
        ->and($period->covers($utc))->toBeTrue()
        ->and($period->covers($zurich))->toBeFalse();
});
