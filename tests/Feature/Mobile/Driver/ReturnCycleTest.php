<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\TourReturnLine;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;

/**
 * Un colis retourné se re-prépare et se recharge sur la même tournée : un
 * second cycle chargement / déchargement / confirmation écrit vraiment, il ne
 * répond pas « accepté » sur les valeurs du premier.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = DriverLoading::scenario();
    $this->s->tour->update(['status' => TourStatus::IN_PROGRESS, 'actual_start_at' => now()]);
    $this->headers = ['driver' => MobileUsers::headers($this, 'chauffeur@depot.test'), 'depot' => MobileUsers::headers($this, 'agent@depot.test')];
    $this->as = function (string $who, array $operations): array {
        app('auth')->forgetGuards();

        return $this->withHeaders($this->headers[$who])->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
    };
    $this->op = fn (string $type, array $payload = []): array => DriverLoading::operation($type, $this->s->tour, ['packageBarcode' => 'B-1', ...$payload]);
    $this->load = fn (): array => ($this->as)('driver', [($this->op)('tour.package.load')])[0];
    $this->unload = fn (array $payload = []): array => ($this->as)('driver', [($this->op)('tour.package.unload', ['condition' => 'ok', ...$payload])])[0];
    $this->confirm = fn (array $payload = []): array => ($this->as)('depot', [($this->op)('depot.return.confirm', ['condition' => 'ok', ...$payload])])[0];
    $this->prepare = fn (): array => ($this->as)('depot', [($this->op)('tour.package.prepare', ['status' => 'prepared', 'expectedStatus' => 'returned'])])[0];
    $this->status = fn (): string => ($this->s->line)('B-1')->status;
    ($this->load)();
    ($this->unload)(['condition' => 'damaged', 'reason' => 'Coin enfoncé']);
    ($this->confirm)(['condition' => 'damaged', 'reason' => 'Bien abîmé']);
});

it('rejoue tout le cycle sur la même tournée, le second écrase le premier', function (): void {
    expect(($this->prepare)()['result'])->toBe('accepted')->and(($this->load)()['result'])->toBe('accepted')->and(($this->status)())->toBe('loaded');

    $unload = ($this->unload)();
    $row = TourReturnLine::sole();
    expect($unload['result'])->toBe('accepted')->and(($this->status)())->toBe('unloaded')
        ->and($row->only(['unload_condition', 'unload_reason', 'confirmed_at', 'confirmed_by', 'confirm_condition', 'confirm_reason', 'stock_location_id']))
        ->toBe(['unload_condition' => 'ok', 'unload_reason' => null, 'confirmed_at' => null, 'confirmed_by' => null, 'confirm_condition' => null, 'confirm_reason' => null, 'stock_location_id' => null]);

    $confirm = ($this->confirm)();
    expect($confirm['result'])->toBe('accepted')->and(($this->status)())->toBe('returned')
        ->and(TourReturnLine::sole()->only(['unload_condition', 'confirm_condition', 'confirm_reason']))->toBe(['unload_condition' => 'ok', 'confirm_condition' => 'ok', 'confirm_reason' => null])
        ->and(AuditLog::where('action', 'order_service_package.unloaded')->count())->toBe(2)
        ->and(AuditLog::where('action', 'order_service_package.returned')->count())->toBe(2);
});

it('accepte au second cycle la confirmation avant le scan : le scan du premier cycle ne compte pas', function (): void {
    ($this->prepare)();
    ($this->load)();

    expect(($this->confirm)()['result'])->toBe('accepted')->and(($this->status)())->toBe('returned')
        ->and(TourReturnLine::sole()->unloaded_at)->toBeNull()
        ->and(AuditLog::where('action', 'order_service_package.returned')->orderByDesc('id')->first()->new_values)->toMatchArray(['driverScanned' => false, 'mismatch' => false]);

    expect(($this->unload)()['result'])->toBe('accepted')->and(($this->status)())->toBe('returned')
        ->and(TourReturnLine::sole()->unload_condition)->toBe('ok');
});

it('ne réécrit toujours rien sur un second scan ou une seconde confirmation du même cycle', function (): void {
    $unloaded = AuditLog::where('action', 'order_service_package.unloaded')->count();

    expect(($this->unload)()['result'])->toBe('accepted')->and(($this->confirm)()['result'])->toBe('accepted')
        ->and(TourReturnLine::sole()->only(['unload_condition', 'confirm_condition']))->toBe(['unload_condition' => 'damaged', 'confirm_condition' => 'damaged'])
        ->and(AuditLog::where('action', 'order_service_package.unloaded')->count())->toBe($unloaded)
        ->and(AuditLog::where('action', 'order_service_package.returned')->count())->toBe(1);
});

it('efface le cycle précédent d’un colis rechargé puis non retrouvé à la clôture', function (): void {
    ($this->prepare)();
    ($this->load)();
    ($this->as)('driver', [($this->op)('tour.return.submit', ['reason' => 'Reste un colis'])]);

    [$closed] = ($this->as)('depot', [($this->op)('depot.return.close', ['reason' => 'Introuvable'])]);

    expect($closed['data']['lines'][0])->toMatchArray(['status' => 'loaded', 'missing' => true, 'confirmedAt' => null, 'unloadedAt' => null, 'unloadCondition' => null])
        ->and(TourReturnLine::sole()->confirmed_at)->toBeNull();
});
