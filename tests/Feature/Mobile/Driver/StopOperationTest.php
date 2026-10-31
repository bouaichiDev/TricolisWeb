<?php

use App\Modules\Identity\Models\User;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Enums\TourStopStatus;
use App\Modules\Tours\Models\TourStop;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;

/**
 * Avancer un arrêt depuis l'application : arrivé, terminé, passé avec motif,
 * aux heures de l'appareil, sur la seule tournée en cours du chauffeur.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = DriverLoading::scenario();
    $this->s->tour->update(['status' => TourStatus::IN_PROGRESS]);
    $this->stop = TourStop::where('tour_id', $this->s->tour->id)->sole();
    $this->op = fn (string $type, array $payload = [], $tour = null): array => DriverLoading::operation($type, $tour ?? $this->s->tour, ['stopId' => $this->stop->id, ...$payload]);
    $this->push = fn (array $operations): array => $this->withHeaders(MobileUsers::headers($this, 'chauffeur@depot.test'))
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
});

it('arrive puis termine un arrêt aux heures de l’appareil, une seule fois', function (): void {
    $arrive = ($this->op)('tour.stop.arrive');

    [$first] = ($this->push)([$arrive]);
    [$again] = ($this->push)([$arrive]);
    [$done] = ($this->push)([($this->op)('tour.stop.complete')]);
    $stop = $this->stop->fresh();

    expect($first['result'])->toBe('accepted')->and($again)->toEqual($first)->and($done['result'])->toBe('accepted')
        ->and($stop->status)->toBe(TourStopStatus::COMPLETED)
        ->and($stop->actual_arrival_at->toIso8601String())->toBe('2026-10-31T06:42:00+00:00');
});

it('passe un arrêt avec un motif, jamais sans', function (): void {
    [$refused] = ($this->push)([($this->op)('tour.stop.skip')]);
    [$skipped] = ($this->push)([($this->op)('tour.stop.skip', ['reason' => 'Route barrée'])]);

    expect($refused['code'])->toBe('invalid')->and($skipped['result'])->toBe('accepted')
        ->and($this->stop->fresh()->status)->toBe(TourStopStatus::SKIPPED);
});

it('refuse d’avancer un arrêt d’une tournée pas partie, ou d’une autre tournée', function (): void {
    $this->s->tour->update(['status' => TourStatus::PLANNED]);
    [$notStarted] = ($this->push)([($this->op)('tour.stop.arrive')]);
    $foreign = TourStop::where('tour_id', $this->s->other->id)->sole();
    [$other] = ($this->push)([DriverLoading::operation('tour.stop.arrive', $this->s->tour, ['stopId' => $foreign->id])]);

    expect($notStarted['code'])->toBe('invalid')->and($other['code'])->toBe('not_found');
});

it('réessaie plus tard, sans rien rejeter, quand un planificateur réserve la tournée', function (): void {
    $this->s->tour->update(['locked_by' => User::factory()->create()->id, 'locked_at' => now()]);

    [$result] = ($this->push)([($this->op)('tour.stop.arrive')]);

    expect($result['result'])->toBe('retry')->and($result['code'])->toBe('reserved')
        ->and($this->stop->fresh()->status)->toBe(TourStopStatus::PENDING);
});

it('ne fait pas avancer un arrêt de la tournée d’un autre chauffeur', function (): void {
    $foreign = TourStop::where('tour_id', $this->s->other->id)->sole();

    [$result] = ($this->push)([DriverLoading::operation('tour.stop.arrive', $this->s->other, ['stopId' => $foreign->id])]);

    expect($result['code'])->toBe('not_found');
});
