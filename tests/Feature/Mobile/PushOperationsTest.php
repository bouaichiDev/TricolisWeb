<?php

use App\Modules\Mobile\Models\MobileDevice;
use App\Modules\Mobile\Models\MobileOperation;
use Illuminate\Support\Str;
use Tests\Support\MobileUsers;

/**
 * Envoi d'opérations : dans l'ordre, une transaction chacune, une seule
 * application par `operationId` — le renvoi rend la réponse enregistrée.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    MobileUsers::depotAgent($this->org);
    MobileUsers::driver($this->org);
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    $this->op = static fn (array $extra = []): array => [
        'operationId' => (string) Str::uuid(), 'type' => 'device.heartbeat', 'payload' => ['battery' => 80],
        'dependsOn' => [], 'occurredAtDevice' => '2026-10-31T08:00:00+01:00', ...$extra,
    ];
    $this->push = fn (array $operations, ?array $headers = null) => $this->withHeaders($headers ?? $this->headers)
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations]);
});

it('applique un lot dans l’ordre et rejoue sans rien réécrire', function (): void {
    $batch = [($this->op)(), ($this->op)(), ($this->op)()];

    $first = ($this->push)($batch)->assertOk()->json('results');
    $again = ($this->push)($batch)->assertOk()->json('results');

    expect(collect($first)->pluck('result')->all())->toBe(['accepted', 'accepted', 'accepted'])
        ->and($again)->toBe($first)
        ->and(MobileOperation::count())->toBe(3)
        ->and(MobileDevice::sole()->last_seen_at)->not->toBeNull();
});

it('rejette une opération dont la dépendance a été refusée, et un type inconnu ; une dépendance inconnue attend', function (): void {
    $unknown = ($this->op)(['type' => 'reception.teleport']);
    $dependent = ($this->op)(['dependsOn' => [$unknown['operationId']]]);
    $orphan = ($this->op)(['dependsOn' => [(string) Str::uuid()]]);

    $results = collect(($this->push)([$unknown, $dependent, $orphan])->assertOk()->json('results'));

    expect($results->pluck('result')->all())->toBe(['rejected', 'rejected', 'retry'])
        ->and($results->pluck('code')->all())->toBe(['unknown_type', 'dependency_failed', 'dependency_pending']);
});

it('refuse un lot trop gros, un identifiant mal formé ou un autre protocole', function (string $case): void {
    $body = match ($case) {
        'trop gros' => ['protocol' => 1, 'operations' => array_map(fn () => ($this->op)(), range(1, 201))],
        'identifiant' => ['protocol' => 1, 'operations' => [($this->op)(['operationId' => 'abc'])]],
        'protocole' => ['protocol' => 2, 'operations' => [($this->op)()]],
    };

    $this->withHeaders($this->headers)->postJson('/api/v1/mobile/sync/operations', $body)->assertUnprocessable();
    expect(MobileOperation::count())->toBe(0);
})->with(['trop gros', 'identifiant', 'protocole']);

it('ne laisse pas un autre compte réutiliser un operationId', function (): void {
    $op = ($this->op)();
    ($this->push)([$op])->assertOk();
    app('auth')->forgetGuards();

    $results = ($this->push)([$op], MobileUsers::headers($this, 'chauffeur@depot.test'))->assertOk()->json('results');

    expect($results[0])->toMatchArray(['result' => 'rejected', 'code' => 'operation_id_taken'])
        ->and(MobileOperation::count())->toBe(1);
});
