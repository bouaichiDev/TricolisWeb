<?php

use App\Modules\Mobile\Models\MobileOperation;
use App\Modules\Mobile\Sync\Handlers\DeviceHeartbeat;
use App\Modules\Organizations\Models\Organization;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\Mobile\TroubleHandler;
use Tests\Support\MobileUsers;

/**
 * Ordre et reprise : un `retry` retient la suite du lot, une dépendance pas
 * encore arrivée attend au lieu d'être rejetée, et les refus métier sont
 * définitifs quelle que soit l'exception qui les porte.
 */
beforeEach(function (): void {
    config(['mobile.operations' => [DeviceHeartbeat::class, TroubleHandler::class]]);
    $this->seed();
    MobileUsers::depotAgent(authOrganization());
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    $this->op = static fn (?string $mode = null, array $dependsOn = [], array $extra = []): array => [
        'operationId' => (string) Str::uuid(), 'type' => 'test.trouble', 'payload' => ['mode' => $mode],
        'dependsOn' => $dependsOn, 'occurredAtDevice' => '2026-10-31T08:00:00+01:00', ...$extra,
    ];
    $this->push = fn (array $operations): array => $this->withHeaders($this->headers)
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
});

it('retient la suite du lot après un retry, sans l’appliquer ni l’enregistrer', function (): void {
    $results = ($this->push)([($this->op)(), ($this->op)('boom'), ($this->op)()]);

    expect(collect($results)->pluck('result')->all())->toBe(['accepted', 'retry', 'retry'])
        ->and($results[2]['code'])->toBe('held')
        ->and(MobileOperation::count())->toBe(1);
});

it('fait attendre une opération dont la dépendance n’est pas encore arrivée', function (): void {
    $first = ($this->op)();
    $dependent = ($this->op)(null, [$first['operationId']]);

    [$waiting] = ($this->push)([$dependent]);
    $later = ($this->push)([$first, $dependent]);

    expect($waiting)->toMatchArray(['result' => 'retry', 'code' => 'dependency_pending'])
        ->and(collect($later)->pluck('result')->all())->toBe(['accepted', 'accepted']);
});

it('rejette définitivement un introuvable ou un interdit levé par le métier', function (): void {
    $results = ($this->push)([($this->op)('missing'), ($this->op)('forbidden')]);

    expect(collect($results)->pluck('code')->all())->toBe(['not_found', 'forbidden'])
        ->and(MobileOperation::where('result', 'rejected')->count())->toBe(2);
});

it('accepte une opération venue d’une horloge déréglée, sans garder son heure', function (): void {
    [$result] = ($this->push)([($this->op)(null, [], ['occurredAtDevice' => '1970-01-01T00:00:00Z'])]);

    expect($result['result'])->toBe('accepted')
        ->and(MobileOperation::sole()->occurred_at_device)->toBeNull();
});

it('ne rend pas la réponse d’une opération enregistrée dans une autre organisation', function (): void {
    $operation = ($this->op)();
    ($this->push)([$operation]);
    MobileOperation::query()->update(['organization_id' => Organization::factory()->create()->id]);

    expect(($this->push)([$operation])[0])->toMatchArray(['result' => 'rejected', 'code' => 'operation_id_taken']);
});

it('lit les dépendances d’un lot précédent en une seule requête', function (): void {
    $firsts = array_map(fn (): array => ($this->op)(), range(1, 25));
    ($this->push)($firsts);
    $dependent = ($this->op)(null, array_column($firsts, 'operationId'));
    DB::enableQueryLog();

    [$result] = ($this->push)([$dependent]);
    $reads = collect(DB::getQueryLog())->filter(static fn (array $query): bool => str_contains($query['query'], '`operation_id` in'));

    expect($result['result'])->toBe('accepted')->and($reads)->toHaveCount(1);
});

it('accepte plus de 20 dépendances, jusqu’à la taille d’un lot', function (): void {
    $firsts = array_map(fn (): array => ($this->op)(), range(1, 25));
    $dependent = ($this->op)(null, array_column($firsts, 'operationId'));

    $results = ($this->push)([...$firsts, $dependent]);

    expect(end($results)['result'])->toBe('accepted');
    config(['mobile.sync.max_operations' => 3]);
    $this->withHeaders($this->headers)->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => [$dependent]])->assertUnprocessable();
});

it('fait attendre une opération `waitsFor` tant que l’autre n’a pas de réponse enregistrée, sans la lier à son résultat', function (): void {
    $retried = ($this->op)('boom');
    $next = ($this->op)(null, [], ['waitsFor' => [$retried['operationId']]]);

    [$alone] = ($this->push)([$next]);
    $sameBatch = ($this->push)([$retried, $next]);
    $refused = ($this->op)('missing', [], ['operationId' => $retried['operationId']]);
    $after = ($this->push)([$refused, $next]);

    expect($alone)->toMatchArray(['result' => 'retry', 'code' => 'dependency_pending'])
        ->and(collect($sameBatch)->pluck('code')->all())->toBe(['server_error', 'held'])
        ->and(collect($after)->pluck('result')->all())->toBe(['rejected', 'accepted'])
        ->and(MobileOperation::count())->toBe(2);
});

it('retrouve une attente `waitsFor` levée par un envoi précédent', function (): void {
    $refused = ($this->op)('missing');
    ($this->push)([$refused]);

    [$next] = ($this->push)([($this->op)(null, [], ['waitsFor' => [$refused['operationId']]])]);

    expect($next['result'])->toBe('accepted');
});
