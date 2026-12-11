<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Orders\Enums\OrderServiceStatus;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Statuses\Models\Status;
use App\Modules\Statuses\Models\StatusTransition;
use App\Modules\Statuses\Services\StatusMachine;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Enums\TourStopStatus;
use App\Modules\Tours\Models\TourStop;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;

/**
 * Livrer colis par colis (`tour.package.deliver`) et clore un service
 * (`tour.service.close`) à un arrêt atteint de la tournée en cours.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = DriverLoading::scenario();
    $this->s->tour->update(['status' => TourStatus::IN_PROGRESS]);
    $this->stop = TourStop::where('tour_id', $this->s->tour->id)->sole();
    $this->stop->update(['status' => TourStopStatus::ARRIVED]);
    $this->deliver = fn (array $payload): array => DriverLoading::operation('tour.package.deliver', $this->s->tour, ['packageBarcode' => 'B-1', 'status' => 'delivered', ...$payload]);
    $this->close = fn (array $payload): array => DriverLoading::operation('tour.service.close', $this->s->tour, ['orderServiceId' => ($this->s->line)('B-1')->order_service_id, 'status' => 'completed', ...$payload]);
    $this->push = fn (array $operations): array => $this->withHeaders(MobileUsers::headers($this, 'chauffeur@depot.test'))
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
    // Chargé comme sur le terrain : par l'opération, qui dit sur quelle tournée.
    ($this->push)([DriverLoading::operation('tour.package.load', $this->s->tour, ['packageBarcode' => 'B-1'])]);
});

it('ne livre pas un colis chargé sur une autre tournée', function (): void {
    AuditLog::where('action', 'order_service_package.loaded')->update(['new_values' => ['status' => 'loaded', 'tourId' => $this->s->other->id]]);

    [$result] = ($this->push)([($this->deliver)([])]);

    expect($result['result'])->toBe('conflict')->and(($this->s->line)('B-1')->status)->toBe('loaded');
});

it('livre un colis chargé, une seule fois même livré deux fois', function (): void {
    [$first] = ($this->push)([($this->deliver)([])]);
    [$twice] = ($this->push)([($this->deliver)([])]);

    expect($first['result'])->toBe('accepted')->and($first['data']['preparation'])->toBe('delivered')
        ->and($twice['result'])->toBe('accepted')
        ->and(AuditLog::where('action', 'order_service_package.delivered')->count())->toBe(1);
});

it('exige un motif pour un refus, et ne livre pas un colis non chargé', function (): void {
    [$noReason] = ($this->push)([($this->deliver)(['status' => 'refused'])]);
    [$refused] = ($this->push)([($this->deliver)(['status' => 'refused', 'reason' => 'Carton ouvert'])]);
    [$notLoaded] = ($this->push)([($this->deliver)(['packageBarcode' => 'B-2'])]);

    expect($noReason['code'])->toBe('invalid')->and($refused['result'])->toBe('accepted')
        ->and($notLoaded['result'])->toBe('conflict');
});

it('ne livre pas à un arrêt pas encore atteint', function (): void {
    $this->stop->update(['status' => TourStopStatus::PENDING]);

    [$result] = ($this->push)([($this->deliver)([])]);

    expect($result['code'])->toBe('invalid');
});

it('clôt un service selon les transitions du référentiel, refusées tant qu’elles ne sont pas décidées', function (): void {
    [$undecided] = ($this->push)([($this->close)([])]);
    $from = Status::where('source', 'order_service')->where('code', OrderServiceStatus::DRAFT->value)->sole();
    $to = Status::where('source', 'order_service')->where('code', OrderServiceStatus::COMPLETED->value)->sole();
    StatusTransition::create(['from_status_id' => $from->id, 'to_status_id' => $to->id, 'is_manual' => true]);
    app(StatusMachine::class)->flush();

    [$closed] = ($this->push)([($this->close)([])]);

    expect($undecided['code'])->toBe('invalid')->and($closed['result'])->toBe('accepted')
        ->and(OrderService::find(($this->s->line)('B-1')->order_service_id)->status)->toBe(OrderServiceStatus::COMPLETED);
});
