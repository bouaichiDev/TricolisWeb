<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Mobile\Models\MobileOperation;
use App\Modules\Mobile\Sync\SyncCursor;
use App\Modules\ProofOfDelivery\Models\ProofOfDelivery;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\TourReturn;
use Carbon\CarbonImmutable;
use Tests\Support\Mobile\SyncChain;

/**
 * La chaîne entière, dans l'ordre puis rejouée, avec un appareil de dépôt et un appareil de chauffeur, par les vraies
 * routes de synchronisation : ce qu'un colis vit de la réception au retour, et ce que chaque appareil en voit.
 */
beforeEach(function (): void {
    $this->seed();
    $this->c = SyncChain::start($this);
    $this->results = static fn (array $responses): array => array_column($responses, 'result');
    $this->allAccepted = fn (array $responses) => expect($responses)->each(fn ($response) => $response->result->toBe('accepted', json_encode($response->value)));
});

it('déroule la chaîne dans l’ordre : C-1 livré, C-2 refusé et revenu au dépôt', function (): void {
    $c = $this->c;

    ($this->allAccepted)($c->push('depot', [$c->check('C-1'), $c->check('C-2')]));
    ($this->allAccepted)($c->push('depot', [$c->prepare('C-1'), $c->prepare('C-2')]));
    ($this->allAccepted)($c->push('driver', [$c->load('C-1'), $c->load('C-2'), $c->depart()]));
    expect($c->tour->fresh()->status)->toBe(TourStatus::IN_PROGRESS);

    ($this->allAccepted)($c->push('driver', [
        $c->arrive(), $c->deliver('C-1'), $c->deliver('C-2', 'refused', 'Carton abîmé'), $c->proof(), $c->closeService(), $c->completeStop(),
    ]));
    ($this->allAccepted)($c->push('driver', [$c->unload('C-2'), $c->submitReturn()]));
    ($this->allAccepted)($c->push('depot', [$c->confirm('C-2'), $c->closeReturn()]));

    expect($c->line('C-1')->status)->toBe('delivered')->and($c->line('C-2')->status)->toBe('returned')
        ->and(ProofOfDelivery::sole()->recipient_name)->toBe('Anne Dupont')
        ->and(TourReturn::sole()->reconciled_at)->not->toBeNull()
        ->and(AuditLog::where('action', 'mobile_operation.rejected')->count())->toBe(0);

    // Ce que voit le dépôt : C-2 est revenu en stock (reçu à sa réception), C-1 est parti pour de bon.
    $since = SyncCursor::encode(CarbonImmutable::now()->subHour());
    $changes = $c->pull('depot', 'changes', ['scope' => "depot:{$c->depot->id}", 'since' => $since])->assertOk()->json();
    $stock = collect($changes['upserts']['packages'])->pluck('barcode')->all();
    $gone = collect($changes['tombstones'])->pluck('id')->all();

    expect($stock)->toBe(['C-2'])->and($gone)->toBe([$c->line('C-1')->package_id])
        ->and($changes['upserts']['tourReturns'])->toBe([]);
});

it('rejoue tout un lot sans rien réécrire : mêmes réponses, mêmes audits', function (): void {
    $c = $this->c;
    $c->push('depot', [$c->prepare('C-1'), $c->prepare('C-2')]);
    $batch = [$c->load('C-1'), $c->load('C-2'), $c->depart(), $c->arrive(), $c->deliver('C-1'), $c->proof()];

    $first = $c->push('driver', $batch);
    $audits = AuditLog::count();
    $journal = MobileOperation::count();
    $second = $c->push('driver', $batch);

    ($this->allAccepted)($first);
    expect($second)->toEqual($first)
        ->and(AuditLog::count())->toBe($audits)
        ->and(MobileOperation::count())->toBe($journal)
        ->and(ProofOfDelivery::count())->toBe(1);
});

it('reprend un lot coupé à moitié : réponse perdue, tout est renvoyé, rien n’est appliqué deux fois', function (): void {
    $c = $this->c;
    $c->push('depot', [$c->prepare('C-1'), $c->prepare('C-2')]);
    $batch = [$c->load('C-1'), $c->load('C-2'), $c->depart(), $c->arrive(), $c->deliver('C-1'), $c->deliver('C-2', 'not_delivered', 'Client absent')];

    // La moitié est validée au serveur ; la réponse n'arrive jamais à l'appareil.
    $lost = $c->push('driver', array_slice($batch, 0, 3));
    $loads = AuditLog::where('action', 'order_service_package.loaded')->count();
    $replayed = $c->push('driver', $batch);

    ($this->allAccepted)($replayed);
    expect(array_slice($replayed, 0, 3))->toEqual($lost)
        ->and(AuditLog::where('action', 'order_service_package.loaded')->count())->toBe($loads)
        ->and(AuditLog::where('action', 'tour.departed')->count())->toBe(1)
        ->and($c->line('C-1')->status)->toBe('delivered')->and($c->line('C-2')->status)->toBe('not_delivered');
});

it('garde la réponse enregistrée d’un conflit au rejeu, même une fois l’état réglé', function (): void {
    $c = $this->c;
    $early = $c->load('C-1');

    [$conflict] = $c->push('driver', [$early]);
    $c->push('depot', [$c->prepare('C-1')]);
    [$again] = $c->push('driver', [$early]);

    expect($conflict['result'])->toBe('conflict')->and($again)->toEqual($conflict)
        ->and($c->line('C-1')->status)->toBe('prepared');
});
