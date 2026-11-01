<?php

use App\Modules\Orders\Enums\OrderServiceStatus;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Statuses\Models\Status;
use App\Modules\Statuses\Models\StatusTransition;
use App\Modules\Statuses\Services\StatusMachine;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Enums\TourStopStatus;
use App\Modules\Tours\Models\ServiceExecution;
use App\Modules\Tours\Models\TourStop;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;

/**
 * Prestations chronométrées (montage, déballage…) : début et fin aux heures de
 * l'appareil, durée réelle calculée ; le statut du service est indépendant de
 * la livraison des colis, et le chauffeur ne touche plus une issue posée.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = DriverLoading::scenario();
    $this->s->tour->update(['status' => TourStatus::IN_PROGRESS]);
    TourStop::where('tour_id', $this->s->tour->id)->update(['status' => TourStopStatus::ARRIVED->value]);
    $this->service = OrderService::findOrFail(($this->s->line)('B-1')->order_service_id);
    $this->service->update(['required_time_minutes' => 45, 'status' => OrderServiceStatus::PLANNED]);
    $this->artisan('tricolis:service-lifecycle', ['--apply' => true]);
    $this->op = fn (string $type, string $at, array $payload = []): array => [
        ...DriverLoading::operation($type, $this->s->tour, ['orderServiceId' => $this->service->id, ...$payload]), 'occurredAtDevice' => $at,
    ];
    $this->push = fn (array $operations): array => $this->withHeaders(MobileUsers::headers($this, 'chauffeur@depot.test'))
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
});

it('chronomètre une prestation : début, fin, durée réelle, statut en cours au démarrage', function (): void {
    [$start] = ($this->push)([($this->op)('tour.service.start', now()->subMinutes(50)->toIso8601String())]);
    [$again] = ($this->push)([($this->op)('tour.service.start', now()->subMinutes(40)->toIso8601String())]);
    [$end] = ($this->push)([($this->op)('tour.service.end', now()->subMinutes(8)->toIso8601String(), ['quantityDone' => 1])]);

    expect($start['result'])->toBe('accepted')->and($again['result'])->toBe('accepted')
        ->and($end['data']['services'][0]['execution']['durationMinutes'])->toBe(42)
        ->and(ServiceExecution::count())->toBe(1)
        ->and($this->service->fresh()->status)->toBe(OrderServiceStatus::IN_PROGRESS);
});

it('retient les heures serveur quand l’horloge de l’appareil est en avance ou la durée invraisemblable', function (string $start, string $end): void {
    ($this->push)([($this->op)('tour.service.start', $start)]);
    [$result] = ($this->push)([($this->op)('tour.service.end', $end, ['quantityDone' => 1])]);

    expect($result['data']['services'][0]['execution'])->toMatchArray(['durationSource' => 'server', 'durationMinutes' => 0]);
})->with([
    'en avance' => fn (): array => [now()->subMinutes(10)->toIso8601String(), now()->addHours(3)->toIso8601String()],
    'deux jours' => fn (): array => [now()->subDays(2)->toIso8601String(), now()->toIso8601String()],
]);

it('ne termine pas une prestation jamais démarrée', function (): void {
    [$result] = ($this->push)([($this->op)('tour.service.end', now()->toIso8601String())]);

    expect($result['code'])->toBe('invalid');
});

it('ne modifie plus un service dont l’issue est posée, même si l’écran des statuts le permettait', function (): void {
    $this->service->update(['status' => OrderServiceStatus::COMPLETED]);
    $statuses = Status::where('source', 'order_service')->get()->keyBy('code');
    StatusTransition::create(['from_status_id' => $statuses['completed']->id, 'to_status_id' => $statuses['failed']->id, 'is_manual' => true]);
    app(StatusMachine::class)->flush();

    [$result] = ($this->push)([($this->op)('tour.service.close', now()->toIso8601String(), ['status' => 'failed', 'reason' => 'x'])]);

    expect($result['code'])->toBe('invalid')->and($this->service->fresh()->status)->toBe(OrderServiceStatus::COMPLETED);
});

it('garde le statut du service indépendant de la livraison des colis', function (): void {
    ($this->s->line)('B-1')->update(['status' => 'loaded']);
    ($this->push)([DriverLoading::operation('tour.package.deliver', $this->s->tour, ['packageBarcode' => 'B-1', 'status' => 'delivered'])]);

    expect($this->service->fresh()->status)->toBe(OrderServiceStatus::PLANNED);
});

it('enregistre les heures de l’appareil en UTC, quel que soit le décalage envoyé', function (): void {
    $start = now()->subMinutes(30)->setTimezone('Europe/Zurich');
    ($this->push)([($this->op)('tour.service.start', $start->toIso8601String())]);

    expect(ServiceExecution::sole()->started_at_device->toIso8601String())->toBe($start->copy()->utc()->toIso8601String());
});
