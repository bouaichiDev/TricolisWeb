<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Identity\Models\User;
use App\Modules\Statuses\Models\Status;
use App\Modules\Statuses\Models\StatusTransition;
use App\Modules\Statuses\Services\StatusMachine;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Enums\TourStopStatus;
use App\Modules\Tours\Models\TourReturn;
use Tests\Support\DriverClosing;
use Tests\Support\DriverLoading;

/**
 * `tour.complete` : le chauffeur termine sa tournée. La transition vient du
 * référentiel, les arrêts ouverts bloquent, l'heure est celle de l'appareil si
 * elle est plausible, et rejouer ne réécrit rien.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = DriverLoading::scenario();
    $this->stop = DriverClosing::clean($this->s);
    $this->end = now()->subMinutes(30)->startOfSecond();
    $this->complete = fn (array $payload = [], $tour = null): array => DriverClosing::at(DriverLoading::operation('tour.complete', $tour ?? $this->s->tour, $payload), $this->end);
    $this->push = fn (array $operations): array => DriverClosing::push($this, $operations)->assertOk()->json('results');
});

it('clôture une tournée sans anomalie, à l’heure de l’appareil, sans ouvrir de retour', function (): void {
    [$result] = ($this->push)([($this->complete)()]);
    $tour = $this->s->tour->fresh();

    expect($result['result'])->toBe('accepted')
        ->and($result['data'])->toMatchArray(['id' => $tour->id, 'status' => 'completed', 'returnOnly' => true, 'return' => null])
        ->and($result['data']['actualEndAt'])->toBe($this->end->copy()->utc()->toIso8601String())
        ->and($tour->status)->toBe(TourStatus::COMPLETED)
        ->and($tour->actual_end_at->equalTo($this->end))->toBeTrue()
        ->and(TourReturn::count())->toBe(0)
        ->and(AuditLog::where('action', 'tour.status_changed')->where('entity_id', $tour->id)->latest('id')->first()->new_values)->toBe(['status' => 'completed'])
        ->and(AuditLog::where('action', 'tour.completed_by_driver')->sole()->new_values)
        ->toMatchArray(['reason' => null, 'anomalies' => [], 'returnStarted' => false]);
});

it('la transition en cours → terminée existe au référentiel semé', function (): void {
    expect(app(StatusMachine::class)->allows('tour', 'in_progress', 'completed'))->toBeTrue();
});

it('suit le référentiel : sans transition vers la cible, pas de clôture', function (): void {
    $ids = Status::where('source', 'tour')->whereIn('code', ['in_progress', 'completed'])->pluck('id', 'code');
    StatusTransition::where('from_status_id', $ids['in_progress'])->where('to_status_id', $ids['completed'])->delete();
    app(StatusMachine::class)->flush();

    [$result] = ($this->push)([($this->complete)()]);

    expect($result)->toMatchArray(['result' => 'rejected', 'code' => 'invalid'])
        ->and($this->s->tour->fresh()->status)->toBe(TourStatus::IN_PROGRESS)
        ->and(AuditLog::where('action', 'tour.completed_by_driver')->count())->toBe(0);
});

it('lit la cible en configuration', function (): void {
    config(['mobile.driver.complete_status' => 'cancelled']);

    ($this->push)([($this->complete)()]);

    expect($this->s->tour->fresh()->status)->toBe(TourStatus::CANCELLED);
});

it('ne clôture pas une tournée qui n’est pas partie', function (): void {
    $this->s->tour->update(['status' => TourStatus::PLANNED]);

    [$result] = ($this->push)([($this->complete)()]);

    expect($result['code'])->toBe('invalid')->and($this->s->tour->fresh()->status)->toBe(TourStatus::PLANNED);
});

it('refuse tant qu’un arrêt reste ouvert et le nomme ; un arrêt passé ne retient plus', function (TourStopStatus $open): void {
    $this->stop->update(['status' => $open]);

    [$result] = ($this->push)([($this->complete)(['reason' => 'Fin de journée'])]);

    expect($result)->toMatchArray(['result' => 'rejected', 'code' => 'invalid'])
        ->and($result['message'])->toContain('arrêt '.$this->stop->sequence)
        ->and($this->s->tour->fresh()->status)->toBe(TourStatus::IN_PROGRESS);

    $this->stop->update(['status' => TourStopStatus::SKIPPED]);
    [$skipped] = ($this->push)([($this->complete)(['reason' => 'Fin de journée'])]);
    expect($skipped['result'])->toBe('accepted');
})->with([[TourStopStatus::PENDING], [TourStopStatus::ARRIVED], [TourStopStatus::IN_PROGRESS]]);

it('rejoue sans rien réécrire, et une seconde clôture rend la tournée inchangée', function (): void {
    $operation = ($this->complete)();

    [$first] = ($this->push)([$operation]);
    [$again] = ($this->push)([$operation]);
    $end = $this->s->tour->fresh()->actual_end_at;
    [$second] = ($this->push)([DriverClosing::at(DriverLoading::operation('tour.complete', $this->s->tour, ['reason' => 'autre']), now())]);

    expect($again)->toEqual($first)->and($second['result'])->toBe('accepted')->and($second['data']['status'])->toBe('completed')
        ->and($this->s->tour->fresh()->actual_end_at->equalTo($end))->toBeTrue()
        ->and(AuditLog::where('action', 'tour.completed_by_driver')->count())->toBe(1);
});

it('réessaie plus tard quand un planificateur réserve la tournée', function (): void {
    $this->s->tour->update(['locked_by' => User::factory()->create()->id, 'locked_at' => now()]);

    [$result] = ($this->push)([($this->complete)()]);

    expect($result)->toMatchArray(['result' => 'retry', 'code' => 'reserved'])->and($this->s->tour->fresh()->status)->toBe(TourStatus::IN_PROGRESS);
});

it('ne clôture ni la tournée d’un autre chauffeur, ni une tournée annulée, ni une tournée réaffectée', function (): void {
    $this->s->other->update(['status' => TourStatus::IN_PROGRESS]);
    [$foreign] = ($this->push)([($this->complete)([], $this->s->other)]);
    expect($foreign['code'])->toBe('not_found')->and($this->s->other->fresh()->status)->toBe(TourStatus::IN_PROGRESS);

    $this->s->tour->update(['status' => TourStatus::CANCELLED]);
    [$cancelled] = ($this->push)([($this->complete)()]);
    expect($cancelled['result'])->toBe('rejected')->and($this->s->tour->fresh()->status)->toBe(TourStatus::CANCELLED);

    $this->s->tour->update(['status' => TourStatus::IN_PROGRESS, 'driver_id' => $this->s->other->driver_id]);
    [$reassigned] = ($this->push)([($this->complete)()]);
    expect($reassigned['code'])->toBe('not_found')->and($this->s->tour->fresh()->status)->toBe(TourStatus::IN_PROGRESS);
});

it('garde l’heure du serveur quand celle de l’appareil n’est pas plausible', function (?string $device): void {
    $operation = [...DriverLoading::operation('tour.complete', $this->s->tour, []), 'occurredAtDevice' => $device];

    ($this->push)([$operation]);

    expect($this->s->tour->fresh()->actual_end_at->between(now()->subMinute(), now()->addMinute()))->toBeTrue();
})->with([
    'absente' => [null],
    'année fausse' => ['2099-01-01T08:00:00+00:00'],
    'en avance au-delà de la tolérance' => fn (): string => now()->addHours(2)->toIso8601String(),
    'avant le départ' => fn (): string => now()->subHours(9)->toIso8601String(),
]);

it('corrige l’heure quand l’horloge de l’appareil est connue fausse', function (): void {
    // L'horloge retarde de 2 h : le geste de « il y a 3 h » a eu lieu il y a 1 h.
    DriverClosing::push($this, [DriverClosing::at(DriverLoading::operation('tour.complete', $this->s->tour, []), now()->subHours(3))], ['sentAtDevice' => now()->subHours(2)->toIso8601String()])->assertOk();

    expect($this->s->tour->fresh()->actual_end_at->between(now()->subMinutes(62), now()->subMinutes(58)))->toBeTrue();
});

it('sert les règles de clôture à l’appareil', function (): void {
    expect(DriverClosing::bootstrap($this)['referentials']['settings']['completion'])->toBe([
        'target' => 'completed', 'allowWithAnomalies' => true, 'requireReason' => true,
        'closedStops' => ['completed', 'skipped', 'cancelled'], 'settledServices' => ['cancelled', 'invoiced'],
    ]);

    config(['mobile.driver.completion.allow_with_anomalies' => false, 'mobile.driver.completion.require_reason' => false]);

    expect(DriverClosing::bootstrap($this)['referentials']['settings']['completion'])->toMatchArray(['allowWithAnomalies' => false, 'requireReason' => false]);
});
