<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Mobile\Sync\DepotStockAway;
use App\Modules\Orders\Enums\OrderServiceStatus;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\TourReturn;
use App\Modules\Tours\Models\TourReturnLine;
use Tests\Support\DriverActivities;
use Tests\Support\DriverClosing;
use Tests\Support\DriverLoading;

/**
 * Les anomalies d'une clôture : acceptables avec un motif, listées à l'audit, sauf
 * si la configuration les refuse. Clôturer ne réconcilie rien et ne change aucun
 * statut de colis, mais un colis resté dans le camion ne redevient pas du stock.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = DriverLoading::scenario();
    $this->push = fn (array $operations): array => DriverClosing::push($this, $operations)->assertOk()->json('results');
    // Chargé comme sur le terrain : par l'opération, qui dit sur quelle tournée.
    ($this->push)([DriverLoading::operation('tour.package.load', $this->s->tour, ['packageBarcode' => 'B-1'])]);
    $this->stop = DriverClosing::clean($this->s);
    $this->line = ($this->s->line)('B-1');
    $this->complete = fn (array $payload = []): array => DriverClosing::at(DriverLoading::operation('tour.complete', $this->s->tour, $payload), now()->subMinutes(30));
    $this->anomalies = fn (): array => AuditLog::where('action', 'tour.completed_by_driver')->sole()->new_values['anomalies'];
    $this->onTruck = function (string $status = 'loaded'): void {
        $this->line->forceFill(['status' => $status])->save();
    };
});

it('exige un motif pour un colis resté dans le camion, puis le liste à l’audit', function (): void {
    ($this->onTruck)();

    [$refused] = ($this->push)([($this->complete)()]);
    expect($refused)->toMatchArray(['result' => 'rejected', 'code' => 'invalid'])->and($refused['message'])->toContain('B-1')
        ->and($this->s->tour->fresh()->status)->toBe(TourStatus::IN_PROGRESS);

    [$accepted] = ($this->push)([($this->complete)(['reason' => '  Client absent, retour demain  '])]);
    $audit = AuditLog::where('action', 'tour.completed_by_driver')->sole()->new_values;

    expect($accepted['result'])->toBe('accepted')
        ->and($audit['reason'])->toBe('Client absent, retour demain')
        ->and($audit['anomalies'])->toBe(['on_truck' => ['B-1'], 'return_not_submitted' => ['T-MOI']])
        ->and($audit['returnStarted'])->toBeTrue();
});

it('classe à part un colis refusé ou non livré encore dans le camion', function (string $status): void {
    ($this->onTruck)($status);

    ($this->push)([($this->complete)(['reason' => 'x'])]);

    expect(($this->anomalies)())->toBe(['refused' => ['B-1'], 'return_not_submitted' => ['T-MOI']]);
})->with(['refused', 'not_delivered']);

it('ne dit pas « retour non déclaré » quand la fin du déchargement est déclarée', function (): void {
    ($this->onTruck)();
    ($this->push)([DriverLoading::operation('tour.return.submit', $this->s->tour, ['reason' => 'Gardé pour demain'])]);

    ($this->push)([($this->complete)(['reason' => 'x'])]);

    expect(($this->anomalies)())->toBe(['on_truck' => ['B-1']]);
});

it('compte un retour commencé et jamais déclaré, même camion vide', function (): void {
    ($this->onTruck)();
    ($this->push)([DriverLoading::operation('tour.package.unload', $this->s->tour, ['packageBarcode' => 'B-1', 'condition' => 'ok'])]);

    [$refused] = ($this->push)([($this->complete)()]);
    ($this->push)([($this->complete)(['reason' => 'x'])]);

    expect($refused['code'])->toBe('invalid')->and(($this->anomalies)())->toBe(['return_not_submitted' => ['T-MOI']]);
});

it('exige un motif pour un service sans issue ; ceux que le chauffeur ne pose plus ne comptent pas', function (): void {
    $service = $this->line->orderService;
    $service->forceFill(['status' => OrderServiceStatus::PLANNED, 'service_number' => 'SRV-9'])->save();
    [$refused] = ($this->push)([($this->complete)()]);
    expect($refused['message'])->toContain('SRV-9');

    $service->forceFill(['status' => OrderServiceStatus::CANCELLED])->save();
    [$accepted] = ($this->push)([($this->complete)()]);
    expect($accepted['result'])->toBe('accepted')->and(($this->anomalies)())->toBe([]);
});

it('compte les activités ouvertes liées à la tournée, pas les autres', function (): void {
    DriverActivities::make($this->s->driver, 'waiting', now()->subHour(), null, ['tour_id' => $this->s->tour->id]);
    DriverActivities::make($this->s->driver, 'break', now()->subHour());

    [$refused] = ($this->push)([($this->complete)()]);
    ($this->push)([($this->complete)(['reason' => 'x'])]);

    expect($refused['code'])->toBe('invalid')->and(($this->anomalies)())->toBe(['open_activities' => ['waiting']]);
});

it('liste les colis non retrouvés d’un retour clos, sans les compter dans le camion', function (): void {
    ($this->onTruck)();
    $return = TourReturn::create(['organization_id' => $this->s->tour->organization_id, 'tour_id' => $this->s->tour->id, 'depot_id' => $this->s->tour->depot_id, 'submitted_at' => now(), 'reconciled_at' => now()]);
    TourReturnLine::create(['tour_return_id' => $return->id, 'order_service_package_id' => $this->line->id, 'package_id' => $this->line->package_id]);

    ($this->push)([($this->complete)(['reason' => 'x'])]);

    expect(($this->anomalies)())->toBe(['missing' => ['B-1']])->and($this->line->fresh()->status)->toBe('loaded');
});

it('refuse toute anomalie quand la configuration les interdit, même avec un motif', function (): void {
    config(['mobile.driver.completion.allow_with_anomalies' => false]);
    ($this->onTruck)();

    [$result] = ($this->push)([($this->complete)(['reason' => 'x'])]);

    expect($result['code'])->toBe('invalid')->and($result['message'])->toContain('B-1')->and($this->s->tour->fresh()->status)->toBe(TourStatus::IN_PROGRESS);
});

it('n’exige pas de motif quand la configuration le dit, et liste quand même', function (): void {
    config(['mobile.driver.completion.require_reason' => false]);
    ($this->onTruck)();

    [$result] = ($this->push)([($this->complete)()]);

    expect($result['result'])->toBe('accepted')->and(($this->anomalies)())->toHaveKey('on_truck');
});

it('refuse une anomalie que le chauffeur n’a pas vue au récapitulatif ; sans liste, le motif suffit', function (): void {
    ($this->onTruck)();

    [$unseen] = ($this->push)([($this->complete)(['reason' => 'x', 'acknowledgedAnomalies' => ['return_not_submitted']])]);
    expect($unseen)->toMatchArray(['result' => 'rejected', 'code' => 'invalid'])->and($unseen['message'])->toContain('B-1')
        ->and($this->s->tour->fresh()->status)->toBe(TourStatus::IN_PROGRESS);

    [$seen] = ($this->push)([($this->complete)(['reason' => 'x', 'acknowledgedAnomalies' => ['on_truck', 'return_not_submitted']])]);
    expect($seen['result'])->toBe('accepted')
        ->and(AuditLog::where('action', 'tour.completed_by_driver')->sole()->new_values['acknowledged'])->toBe(['on_truck', 'return_not_submitted']);
});

it('garde hors du stock un colis resté dans le camion : le retour commence à la clôture', function (): void {
    ($this->onTruck)();
    ($this->push)([($this->complete)(['reason' => 'x'])]);

    expect(TourReturn::where('tour_id', $this->s->tour->id)->sole()->only(['submitted_at', 'reconciled_at']))->toBe(['submitted_at' => null, 'reconciled_at' => null])
        ->and(DepotStockAway::packages()->pluck('package_id')->all())->toContain($this->line->package_id)
        ->and($this->line->fresh()->status)->toBe('loaded');

    // Sans ce retour, la tournée terminée rendrait le colis au stock (règle du portail fournisseur).
    TourReturn::query()->delete();
    expect(DepotStockAway::packages()->pluck('package_id')->all())->not->toContain($this->line->package_id);
});

it('laisse le retour se faire après la clôture, et sert la tournée en retour seul', function (): void {
    ($this->onTruck)();
    ($this->push)([($this->complete)(['reason' => 'x'])]);

    expect(collect(DriverClosing::bootstrap($this)['entities']['tours'])->firstWhere('id', $this->s->tour->id))->toMatchArray(['status' => 'completed', 'returnOnly' => true]);

    [$unload] = ($this->push)([DriverLoading::operation('tour.package.unload', $this->s->tour, ['packageBarcode' => 'B-1', 'condition' => 'ok'])]);
    [$submit] = ($this->push)([DriverLoading::operation('tour.return.submit', $this->s->tour, [])]);

    expect($unload['result'])->toBe('accepted')->and($unload['data']['preparation'])->toBe('unloaded')
        ->and($submit['result'])->toBe('accepted')->and($submit['data']['return']['submittedAt'])->not->toBeNull();
});
