<?php

use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\TourReturn;
use App\Modules\Tours\Models\TourStop;
use App\Modules\Tours\Models\TourStopService;
use Tests\Support\DriverLoading;
use Tests\Support\MobileTours;
use Tests\Support\MobileUsers;

/**
 * Une tournée terminée ou ancienne reste celle de son chauffeur pour son
 * retour : ses opérations de déchargement ne sont plus refusées pour de bon,
 * l'instantané la sert tant que le retour n'est pas clos ; la livraison, elle,
 * reste fermée. Un colis replanifié après chargement reste visible.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = DriverLoading::scenario();
    $this->s->tour->update(['status' => TourStatus::IN_PROGRESS, 'actual_start_at' => now()]);
    $this->depot = $this->s->tour->depot;
    $this->headers = MobileUsers::headers($this, 'chauffeur@depot.test');
    $this->push = fn (array $operations): array => $this->withHeaders($this->headers)
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
    $this->op = fn (string $type, array $payload = []): array => DriverLoading::operation($type, $this->s->tour, $payload);
    $this->unload = fn (array $payload = []): array => ($this->op)('tour.package.unload', ['packageBarcode' => 'B-1', 'condition' => 'ok', ...$payload]);
    $this->feed = fn (): array => $this->withHeaders($this->headers)->getJson('/api/v1/mobile/sync/bootstrap?scope=driver')->assertOk()->json('entities');
    $this->tourNumbers = fn (): array => collect(($this->feed)()['tours'])->pluck('number')->all();
    ($this->push)([($this->op)('tour.package.load', ['packageBarcode' => 'B-1'])]);
});

it('décharge et déclare la fin sur une tournée terminée, même ancienne', function (string $status): void {
    $this->s->tour->update(['status' => $status, 'tour_date' => now()->subDays(30)->toDateString()]);

    [$unload, $submit] = ($this->push)([($this->unload)(), ($this->op)('tour.return.submit')]);

    expect($unload['result'])->toBe('accepted')->and($unload['data']['preparation'])->toBe('unloaded')
        ->and($submit['result'])->toBe('accepted')->and($submit['data']['return']['submittedAt'])->not->toBeNull()
        ->and($submit['data']['returnOnly'])->toBeTrue();
})->with(['completed', 'cancelled']);

it('reste fermé à la livraison et au chargement sur une telle tournée', function (): void {
    $this->s->tour->update(['status' => TourStatus::COMPLETED]);

    [$deliver] = ($this->push)([($this->op)('tour.package.deliver', ['packageBarcode' => 'B-1', 'status' => 'delivered'])]);
    [$load] = ($this->push)([($this->op)('tour.package.load', ['packageBarcode' => 'B-2'])]);
    [$depart] = ($this->push)([($this->op)('tour.depart', ['partial' => false])]);

    expect($deliver['code'])->toBe('not_found')->and($load['code'])->toBe('not_found')->and($depart['code'])->toBe('not_found')
        ->and(($this->s->line)('B-1')->status)->toBe('loaded');
});

it('ne connaît pas la tournée réaffectée à un autre chauffeur', function (): void {
    $this->s->tour->update(['status' => TourStatus::COMPLETED, 'driver_id' => $this->s->other->driver_id]);

    [$unload, $submit] = ($this->push)([($this->unload)(), ($this->op)('tour.return.submit', ['reason' => 'x'])]);

    expect($unload['code'])->toBe('not_found')->and($submit['code'])->toBe('not_found')->and(TourReturn::count())->toBe(0);
});

it('sert la tournée partie dont il reste des colis, en retour seul, tant que le retour n’est pas clos', function (string $status): void {
    $this->s->tour->update(['status' => $status, 'tour_date' => now()->subDays(3)->toDateString()]);

    $served = collect(($this->feed)()['tours'])->firstWhere('number', 'T-MOI');
    ($this->push)([($this->unload)(), ($this->op)('tour.return.submit')]);
    TourReturn::query()->update(['reconciled_at' => now()]);

    expect($served)->toMatchArray(['status' => $status, 'returnOnly' => true])->and(($this->tourNumbers)())->toBe([]);
})->with(['completed', 'in_progress']);

it('dit qu’une tournée du jour n’est pas en retour seul', function (): void {
    expect(collect(($this->feed)()['tours'])->firstWhere('number', 'T-MOI')['returnOnly'])->toBeFalse();
});

it('ne sert plus une tournée sans retour commencé hors de la fenêtre, mais la sert à tout âge si le retour est commencé', function (): void {
    $this->s->tour->update(['status' => TourStatus::COMPLETED, 'tour_date' => now()->subDays(8)->toDateString()]);
    $old = ($this->tourNumbers)();
    TourReturn::create(['tour_id' => $this->s->tour->id, 'organization_id' => $this->s->org->id, 'depot_id' => $this->s->tour->depot_id]);

    expect($old)->toBe([])->and(($this->tourNumbers)())->toBe(['T-MOI']);
});

it('ne sert pas une tournée partie dont le camion est vide, ni une tournée annulée jamais partie', function (): void {
    ($this->s->line)('B-1')->forceFill(['status' => 'delivered'])->save();
    $this->s->tour->update(['status' => TourStatus::COMPLETED]);
    $empty = ($this->tourNumbers)();
    ($this->s->line)('B-1')->forceFill(['status' => 'loaded'])->save();
    $this->s->tour->update(['status' => TourStatus::CANCELLED, 'actual_start_at' => null]);
    $never = ($this->tourNumbers)();
    $this->s->tour->update(['actual_start_at' => now()]);

    expect($empty)->toBe([])->and($never)->toBe([])->and(($this->tourNumbers)())->toBe(['T-MOI']);
});

it('sert un colis replanifié après chargement, signalé, sans arrêt, et le décharge', function (): void {
    TourStopService::query()->where('order_service_id', ($this->s->line)('B-1')->order_service_id)->update(['is_active_assignment' => false]);

    $row = collect(($this->feed)()['tourPackages'])->firstWhere('package.barcode', 'B-1');
    [$unload] = ($this->push)([($this->unload)()]);
    [$submit] = ($this->push)([($this->op)('tour.return.submit')]);

    expect($row)->toMatchArray(['tourId' => $this->s->tour->id, 'replanned' => true, 'preparation' => 'loaded'])
        ->and($row['stop'])->toBe(['id' => null, 'sequence' => null, 'name' => null, 'city' => null])
        ->and($row['service']['id'])->toBe(($this->s->line)('B-1')->order_service_id)
        ->and($row['order']['customer']['code'])->toBe('ikea')
        ->and($unload['data'])->toMatchArray(['id' => ($this->s->line)('B-1')->id, 'replanned' => true, 'preparation' => 'unloaded', 'unloadCondition' => 'ok'])
        ->and($submit['result'])->toBe('accepted')
        ->and(collect(($this->feed)()['tourPackages'])->firstWhere('package.barcode', 'B-1')['replanned'])->toBeTrue();
});

it('ne sert un colis qu’une fois quand il est replanifié sur une autre tournée du même chauffeur : la ligne active', function (): void {
    $service = ($this->s->line)('B-1')->order_service_id;
    TourStopService::query()->where('order_service_id', $service)->update(['is_active_assignment' => false]);
    $second = MobileTours::tour($this->depot, 'T-2', ['driver_id' => $this->s->driver->id]);
    TourStopService::factory()->forStop(TourStop::factory()->forTour($second)->atSequence(1)->create())->create(['order_service_id' => $service, 'is_active_assignment' => true]);

    $rows = collect(($this->feed)()['tourPackages'])->where('package.barcode', 'B-1')->values();

    expect($rows)->toHaveCount(1)->and($rows[0])->toMatchArray(['tourId' => $second->id, 'replanned' => false]);
});

it('ne sert pas un colis replanifié qui n’est plus dans un état de retour', function (): void {
    TourStopService::query()->where('order_service_id', ($this->s->line)('B-1')->order_service_id)->update(['is_active_assignment' => false]);
    ($this->s->line)('B-1')->forceFill(['status' => 'prepared'])->save();

    expect(collect(($this->feed)()['tourPackages'])->where('package.barcode', 'B-1'))->toBeEmpty();
});

it('sert l’état et le motif du déchargement sur la ligne, tant que le colis est revenu', function (): void {
    $before = collect(($this->feed)()['tourPackages'])->firstWhere('package.barcode', 'B-1');
    ($this->push)([($this->unload)(['condition' => 'damaged', 'reason' => 'Coin enfoncé'])]);
    $after = collect(($this->feed)()['tourPackages'])->firstWhere('package.barcode', 'B-1');

    expect($before)->toMatchArray(['unloadCondition' => null, 'unloadReason' => null, 'replanned' => false])
        ->and($after)->toMatchArray(['preparation' => 'unloaded', 'unloadCondition' => 'damaged', 'unloadReason' => 'Coin enfoncé']);
});

it('rend l’état actuel du colis en conflit, même replanifié et livré ou rechargé ailleurs', function (): void {
    TourStopService::query()->where('order_service_id', ($this->s->line)('B-1')->order_service_id)->update(['is_active_assignment' => false]);
    ($this->s->line)('B-1')->forceFill(['status' => 'delivered'])->save();

    [$conflict] = ($this->push)([($this->unload)()]);

    expect($conflict['result'])->toBe('conflict')
        ->and($conflict['current'])->toMatchArray(['id' => ($this->s->line)('B-1')->id, 'tourId' => $this->s->tour->id, 'replanned' => true, 'preparation' => 'delivered']);
});
