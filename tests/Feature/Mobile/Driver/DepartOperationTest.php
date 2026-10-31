<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Tours\Enums\TourStatus;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;

/**
 * `tour.depart` : le chauffeur valide son chargement et part. Un chargement
 * incomplet exige un départ partiel explicite, avec motif ; l'heure de départ
 * est celle de l'appareil.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = DriverLoading::scenario();
    ($this->s->line)('B-1')->update(['status' => 'loaded']);
    $this->depart = fn (array $payload): array => DriverLoading::operation('tour.depart', $this->s->tour, $payload);
    $this->push = fn (array $operations): array => $this->withHeaders(MobileUsers::headers($this, 'chauffeur@depot.test'))
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
});

it('refuse un départ incomplet non déclaré, ou partiel sans motif', function (array $payload): void {
    [$result] = ($this->push)([($this->depart)($payload)]);

    expect($result['code'])->toBe('invalid')->and($this->s->tour->fresh()->status)->toBe(TourStatus::PLANNED);
})->with([[['partial' => false]], [['partial' => true]]]);

it('part partiellement avec un motif, à l’heure de l’appareil, une seule fois', function (): void {
    $operation = ($this->depart)(['partial' => true, 'reason' => 'B-2 pas prêt, livré demain']);

    [$first] = ($this->push)([$operation]);
    [$again] = ($this->push)([($this->depart)(['partial' => true, 'reason' => 'autre'])]);
    $tour = $this->s->tour->fresh();

    expect($first['result'])->toBe('accepted')->and($again['result'])->toBe('accepted')
        ->and($first['data']['actualStartAt'])->toBe('2026-10-31T06:42:00+00:00')
        ->and($tour->status)->toBe(TourStatus::IN_PROGRESS)
        ->and($tour->actual_start_at->toIso8601String())->toBe('2026-10-31T06:42:00+00:00')
        ->and(AuditLog::where('action', 'tour.departed')->sole()->new_values)->toMatchArray(['partial' => true, 'reason' => 'B-2 pas prêt, livré demain', 'notLoaded' => 1]);
});

it('part sans motif quand tout est chargé', function (): void {
    ($this->s->line)('B-2')->update(['status' => 'loaded']);

    [$result] = ($this->push)([($this->depart)(['partial' => false])]);

    expect($result['result'])->toBe('accepted')->and($this->s->tour->fresh()->status)->toBe(TourStatus::IN_PROGRESS);
});
