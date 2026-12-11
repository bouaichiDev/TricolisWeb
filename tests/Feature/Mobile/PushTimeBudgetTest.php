<?php

use App\Modules\Mobile\Models\MobileOperation;
use App\Modules\Mobile\Sync\Handlers\DeviceHeartbeat;
use Illuminate\Support\Facades\Date;
use Illuminate\Support\Str;
use Tests\Support\MobileUsers;

/**
 * Un lot ne dépasse pas la limite d'exécution de PHP : passé `mobile.sync.time_budget_seconds`, le reste du lot répond
 * `retry` / `held`, rien n'est perdu ni appliqué en désordre, et l'appareil le renvoie au passage suivant. Une opération au
 * moins avance à chaque envoi : un lot lent ne tourne jamais en rond.
 */
beforeEach(function (): void {
    config(['mobile.operations' => [DeviceHeartbeat::class]]);
    $this->seed();
    MobileUsers::depotAgent(authOrganization());
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    $this->batch = array_map(static fn (): array => ['operationId' => (string) Str::uuid(), 'type' => 'device.heartbeat', 'occurredAtDevice' => '2026-10-31T08:00:00+01:00'], range(1, 3));
    $this->push = fn (array $operations): array => $this->withHeaders($this->headers)
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
});

it('répond held au reste du lot une fois le budget écoulé, en ayant fait avancer au moins une opération', function (): void {
    config(['mobile.sync.time_budget_seconds' => 0]);

    $results = ($this->push)($this->batch);

    expect(array_column($results, 'result'))->toBe(['accepted', 'retry', 'retry'])
        ->and(array_column($results, 'code'))->toBe(['held', 'held'])
        ->and(MobileOperation::count())->toBe(1);
});

it('reprend là où le budget s’est arrêté : le rejeu rend la réponse enregistrée et applique la suite', function (): void {
    config(['mobile.sync.time_budget_seconds' => 0]);
    $first = ($this->push)($this->batch);

    config(['mobile.sync.time_budget_seconds' => 3600]);
    $second = ($this->push)($this->batch);

    expect($second[0])->toEqual($first[0])
        ->and(array_column($second, 'result'))->toBe(['accepted', 'accepted', 'accepted'])
        ->and(MobileOperation::count())->toBe(3);
});

it('ne retient rien tant que le budget n’est pas écoulé, et le compte par défaut laisse la marge de la limite PHP', function (): void {
    expect(array_column(($this->push)($this->batch), 'result'))->toBe(['accepted', 'accepted', 'accepted'])
        ->and(config('mobile.sync.time_budget_seconds'))->toBe(20);
});

it('mesure le budget sur l’horloge réelle : figer l’horloge de l’application ne le suspend pas', function (): void {
    config(['mobile.sync.time_budget_seconds' => 0]);
    Date::setTestNow(now());

    expect(array_column(($this->push)($this->batch), 'result'))->toBe(['accepted', 'retry', 'retry']);
});
