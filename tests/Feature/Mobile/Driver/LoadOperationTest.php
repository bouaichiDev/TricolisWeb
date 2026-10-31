<?php

use App\Modules\Agencies\Models\Depot;
use App\Modules\Audit\Models\AuditLog;
use App\Modules\Tours\Models\TourStop;
use App\Modules\Tours\Models\TourStopService;
use Tests\Support\DriverLoading;
use Tests\Support\MobileTours;
use Tests\Support\MobileUsers;

/**
 * `tour.package.load` : le chauffeur charge un colis prêt de sa tournée. Un
 * colis encore à préparer ne se charge pas à l'aveugle : conflit avec l'état
 * actuel (la préparation du dépôt peut arriver après).
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = DriverLoading::scenario();
    $this->load = fn (array $payload, $tour = null): array => DriverLoading::operation('tour.package.load', $tour ?? $this->s->tour, $payload);
    $this->push = fn (array $operations): array => $this->withHeaders(MobileUsers::headers($this, 'chauffeur@depot.test'))
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
});

it('charge un colis prêt, une seule fois même rejoué ou rescanné', function (): void {
    $operation = ($this->load)(['packageBarcode' => 'B-1']);

    [$first] = ($this->push)([$operation]);
    [$again] = ($this->push)([$operation]);
    [$scanned] = ($this->push)([($this->load)(['packageBarcode' => 'B-1'])]);

    expect($first['result'])->toBe('accepted')->and($first['data']['preparation'])->toBe('loaded')
        ->and($again)->toEqual($first)->and($scanned['result'])->toBe('accepted')
        ->and(($this->s->line)('B-1')->status)->toBe('loaded')
        ->and(AuditLog::where('action', 'order_service_package.loaded')->count())->toBe(1);
});

it('met en conflit le chargement d’un colis encore à préparer', function (): void {
    [$result] = ($this->push)([($this->load)(['packageBarcode' => 'B-2'])]);

    expect($result['result'])->toBe('conflict')
        ->and($result['current']['preparation'])->toBe('pending')
        ->and(($this->s->line)('B-2')->status)->toBe('pending');
});

it('ne trouve ni le colis d’une autre tournée, ni la tournée d’un autre chauffeur', function (): void {
    [$foreign] = ($this->push)([($this->load)(['packageBarcode' => 'F-1'])]);
    [$theirs] = ($this->push)([($this->load)(['packageBarcode' => 'F-1'], $this->s->other)]);

    expect($foreign['code'])->toBe('not_found')->and($theirs['code'])->toBe('not_found');
});

it('refuse le chargement à un compte qui n’est pas chauffeur', function (): void {
    $result = $this->withHeaders(MobileUsers::headers($this, 'agent@depot.test'))
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => [($this->load)(['packageBarcode' => 'B-1'])]])->assertOk()->json('results.0');

    expect($result['code'])->toBe('forbidden')->and(($this->s->line)('B-1')->status)->toBe('prepared');
});

it('ne tient pas pour chargé ici un colis chargé sur une autre tournée', function (): void {
    ($this->push)([($this->load)(['packageBarcode' => 'B-1'])]);
    // Le service est réaffecté à une autre tournée du même chauffeur : la ligne B-1 la suit, déjà « chargée » sur T-MOI.
    $planned = TourStopService::where('order_service_id', ($this->s->line)('B-1')->order_service_id)->sole();
    $planned->update(['is_active_assignment' => false]);
    $other = MobileTours::tour(Depot::findOrFail($this->s->tour->depot_id), 'T-BIS', ['driver_id' => $this->s->driver->id]);
    $stop = TourStop::factory()->forTour($other)->atSequence(1)->create();
    TourStopService::factory()->forStop($stop)->create(['order_service_id' => $planned->order_service_id]);

    [$result] = ($this->push)([DriverLoading::operation('tour.package.load', $other, ['packageBarcode' => 'B-1'])]);

    expect($result['result'])->toBe('conflict');
});

it('ne charge pas un colis d’un service retiré de la tournée', function (): void {
    TourStopService::query()->update(['is_active_assignment' => false]);

    [$result] = ($this->push)([($this->load)(['packageBarcode' => 'B-1'])]);

    expect($result['code'])->toBe('not_found');
});
