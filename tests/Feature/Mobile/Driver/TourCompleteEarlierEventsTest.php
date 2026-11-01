<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Claims\Models\Claim;
use App\Modules\Orders\Enums\OrderServiceStatus;
use App\Modules\ProofOfDelivery\Models\ProofOfDelivery;
use App\Modules\Statuses\Models\Status;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Enums\TourStopStatus;
use Tests\Support\DriverClosing;
use Tests\Support\DriverLoading;

/**
 * Après la clôture, un geste **antérieur** arrive encore (second appareil, renvoi,
 * médias encore en cours d'envoi) : il s'applique. Un geste postérieur reste refusé,
 * comme un geste sans heure : rien ne permet alors de dire qu'il précède la clôture.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = DriverLoading::scenario();
    $this->push = fn (array $operations, array $extra = []): array => DriverClosing::push($this, $operations, $extra)->assertOk()->json('results');
    ($this->push)([DriverLoading::operation('tour.package.load', $this->s->tour, ['packageBarcode' => 'B-1'])]);
    $this->stop = DriverClosing::clean($this->s);
    $this->service = ($this->s->line)('B-1')->orderService;
    ($this->s->line)('B-1')->forceFill(['status' => 'loaded'])->save();
    $this->end = now()->subMinutes(30)->startOfSecond();
    [$closed] = ($this->push)([DriverClosing::at(DriverLoading::operation('tour.complete', $this->s->tour, ['reason' => 'Fin de journée']), $this->end)]);
    expect($closed['result'])->toBe('accepted');
    $this->before = $this->end->copy()->subMinutes(20);
    $this->after = $this->end->copy()->addMinutes(20);
    $this->deliver = fn ($when): array => DriverClosing::at(DriverLoading::operation('tour.package.deliver', $this->s->tour, ['packageBarcode' => 'B-1', 'status' => 'delivered']), $when);
    $this->proof = fn ($when): array => DriverClosing::at(DriverLoading::operation('tour.stop.proof', $this->s->tour, [
        'orderServiceId' => $this->service->id, 'recipientName' => 'Anne', 'signerInformed' => false, 'noSignatureReason' => 'Client pressé',
    ]), $when);
});

it('accepte une livraison saisie avant la clôture', function (): void {
    [$result] = ($this->push)([($this->deliver)($this->before)]);

    expect($result['result'])->toBe('accepted')->and($result['data']['preparation'])->toBe('delivered')
        ->and(($this->s->line)('B-1')->status)->toBe('delivered')
        ->and($this->s->tour->fresh()->status)->toBe(TourStatus::COMPLETED);
});

it('refuse une livraison saisie après la clôture', function (): void {
    [$late] = ($this->push)([($this->deliver)($this->after)]);

    expect($late['code'])->toBe('not_found')->and(($this->s->line)('B-1')->status)->toBe('loaded');
});

it('accepte dans la tolérance d’horloge, pas au-delà', function (): void {
    config(['mobile.driver.clock_skew_minutes' => 5]);

    [$beyond] = ($this->push)([($this->deliver)($this->end->copy()->addMinutes(6))]);
    [$within] = ($this->push)([($this->deliver)($this->end->copy()->addMinutes(4))]);

    expect($beyond['code'])->toBe('not_found')->and($within['result'])->toBe('accepted');
});

it('refuse un geste sans heure de l’appareil : rien ne dit qu’il précède la clôture', function (): void {
    [$none] = ($this->push)([($this->deliver)(null)]);
    [$implausible] = ($this->push)([[...($this->deliver)(null), 'occurredAtDevice' => '2019-01-01T08:00:00+00:00']]);

    expect($none['code'])->toBe('not_found')->and($implausible['code'])->toBe('not_found');
});

it('refuse un geste plus ancien que `max_offline_days` : une horloge très en retard n’est pas une preuve', function (): void {
    config(['mobile.driver.max_offline_days' => 7]);

    [$old] = ($this->push)([($this->deliver)(now()->subDays(8))]);
    [$recent] = ($this->push)([($this->deliver)(now()->subDays(6))]);

    expect($old['code'])->toBe('not_found')->and($recent['result'])->toBe('accepted');
});

it('corrige une horloge connue fausse : un geste postérieur ne passe pas pour antérieur', function (): void {
    // L'horloge retarde de 2 h : « avant la clôture » sur l'appareil, bien après en réalité.
    [$result] = ($this->push)([($this->deliver)($this->before)], ['sentAtDevice' => now()->subHours(2)->toIso8601String()]);

    expect($result['code'])->toBe('not_found')->and(($this->s->line)('B-1')->status)->toBe('loaded');
});

it('n’applique pas la livraison d’un colis déchargé depuis : conflit, l’état ne régresse pas', function (): void {
    ($this->s->line)('B-1')->forceFill(['status' => 'unloaded'])->save();

    [$result] = ($this->push)([($this->deliver)($this->before)]);

    expect($result['result'])->toBe('conflict')->and(($this->s->line)('B-1')->status)->toBe('unloaded');
});

it('accepte une preuve saisie avant la clôture, à l’arrêt terminé', function (): void {
    [$result] = ($this->push)([($this->proof)($this->before)]);

    expect($result['result'])->toBe('accepted')->and(ProofOfDelivery::where('order_service_id', $this->service->id)->sole()->tour_stop_id)->toBe($this->stop->id);
});

it('refuse une preuve postérieure', function (): void {
    [$result] = ($this->push)([($this->proof)($this->after)]);

    expect($result['code'])->toBe('not_found')->and(ProofOfDelivery::count())->toBe(0);
});

it('n’accepte pas une preuve sur un arrêt jamais atteint, passé sans arrivée', function (): void {
    $this->stop->update(['status' => TourStopStatus::SKIPPED, 'actual_arrival_at' => null]);

    [$result] = ($this->push)([($this->proof)($this->before)]);

    expect($result['code'])->toBe('invalid')->and(ProofOfDelivery::count())->toBe(0);
});

it('accepte un arrêt antérieur à la clôture, et rejoue un arrêt déjà terminé sans rien écrire', function (): void {
    $stopOp = fn (string $type, $when): array => DriverClosing::at(DriverLoading::operation($type, $this->s->tour, ['stopId' => $this->stop->id]), $when);

    [$replayed] = ($this->push)([$stopOp('tour.stop.complete', $this->before)]);
    expect($replayed['result'])->toBe('accepted');

    // Clôturée ailleurs (portail, back-office), l'arrêt est resté ouvert.
    $this->stop->update(['status' => TourStopStatus::ARRIVED]);
    [$done] = ($this->push)([$stopOp('tour.stop.complete', $this->before)]);
    expect($done['result'])->toBe('accepted')->and($this->stop->fresh()->status)->toBe(TourStopStatus::COMPLETED);

    $this->stop->fresh()->update(['status' => TourStopStatus::ARRIVED]);
    [$later] = ($this->push)([$stopOp('tour.stop.complete', $this->after)]);
    expect($later['code'])->toBe('not_found')->and($this->stop->fresh()->status)->toBe(TourStopStatus::ARRIVED);
});

it('accepte l’issue d’un service, sa prestation et une réclamation antérieures', function (): void {
    $this->service->forceFill(['status' => OrderServiceStatus::PLANNED])->save();
    Status::firstOrCreate(['source' => 'claim', 'code' => 'open'], ['status' => 1, 'label' => 'Ouverte', 'position' => 10, 'is_default' => true, 'active' => true]);
    $op = fn (string $type, array $payload = []): array => DriverClosing::at(DriverLoading::operation($type, $this->s->tour, ['orderServiceId' => $this->service->id, ...$payload]), $this->before);

    [$start] = ($this->push)([$op('tour.service.start')]);
    [$end] = ($this->push)([$op('tour.service.end')]);
    [$close] = ($this->push)([$op('tour.service.close', ['status' => 'completed'])]);
    [$claim] = ($this->push)([$op('tour.claim.create', ['claimType' => 'damaged', 'description' => 'Carton enfoncé'])]);

    expect([$start['result'], $end['result'], $close['result'], $claim['result']])->toBe(['accepted', 'accepted', 'accepted', 'accepted'])
        ->and($this->service->fresh()->status)->toBe(OrderServiceStatus::COMPLETED)
        ->and(Claim::where('order_service_id', $this->service->id)->count())->toBe(1);
});

it('reste fermée au départ et au chargement, même antérieurs', function (): void {
    [$depart] = ($this->push)([DriverClosing::at(DriverLoading::operation('tour.depart', $this->s->tour, ['partial' => false]), $this->before)]);
    [$load] = ($this->push)([DriverClosing::at(DriverLoading::operation('tour.package.load', $this->s->tour, ['packageBarcode' => 'B-1']), $this->before)]);

    expect($depart['code'])->toBe('not_found')->and($load['code'])->toBe('not_found')
        ->and(AuditLog::where('action', 'tour.departed')->count())->toBe(0);
});

it('reste refusé sur une tournée annulée ou réaffectée', function (): void {
    $this->s->tour->update(['status' => TourStatus::CANCELLED]);
    [$cancelled] = ($this->push)([($this->deliver)($this->before)]);
    expect($cancelled['code'])->toBe('not_found');

    $this->s->tour->update(['status' => TourStatus::COMPLETED, 'driver_id' => $this->s->other->driver_id]);
    [$reassigned] = ($this->push)([($this->deliver)($this->before)]);
    expect($reassigned['code'])->toBe('not_found')->and(($this->s->line)('B-1')->status)->toBe('loaded');
});

it('refuse sur une tournée terminée sans heure de fin : rien à comparer', function (): void {
    $this->s->tour->update(['actual_end_at' => null]);

    [$result] = ($this->push)([($this->deliver)($this->before)]);

    expect($result['code'])->toBe('not_found');
});
