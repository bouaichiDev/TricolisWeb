<?php

use App\Modules\Mobile\Models\MobileOperation;
use Tests\Support\Mobile\SyncChain;

/**
 * Le journal est la garantie d'idempotence : une opération inconnue plus ancienne que lui est refusée, pas réappliquée.
 * Et les durées arrivent à l'appareil par les référentiels.
 */
beforeEach(function (): void {
    $this->seed();
    $this->c = SyncChain::start($this);
});

/** Un appareil à l'heure : l'écart de son horloge est connu, son heure peut être jugée. */
function pushOnTime(mixed $test, SyncChain $c, array $operation): array
{
    app('auth')->forgetGuards();

    return $test->withHeaders($c->headers['driver'])->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'sentAtDevice' => now()->toIso8601String(), 'operations' => [$operation]])->assertOk()->json('results');
}

it('refuse une opération inconnue plus ancienne que la fenêtre, et rien n’est appliqué', function (): void {
    $c = $this->c;
    $operation = [...$c->depart(true, 'Partie sans tout'), 'occurredAtDevice' => now()->subDays(366)->toIso8601String()];

    [$result] = pushOnTime($this, $c, $operation);

    expect($result)->toMatchArray(['result' => 'rejected', 'code' => 'too_old'])
        ->and($c->tour->fresh()->actual_start_at)->toBeNull();
    // Le refus est un accusé comme un autre : le rejeu le rend à l'identique.
    expect(pushOnTime($this, $c, $operation)[0])->toBe($result);
});

it('applique une opération à l’intérieur de la fenêtre, jusqu’à sa borne', function (): void {
    $c = $this->c;
    $operation = [...$c->depart(true, 'Partie sans tout'), 'occurredAtDevice' => now()->subDays(365)->addMinute()->toIso8601String()];

    [$result] = $c->push('driver', [$operation]);

    expect($result['code'] ?? null)->not->toBe('too_old');
});

it('corrige d’abord une horloge déréglée, connue par `sentAtDevice` : la preuve d’aujourd’hui n’est pas perdue', function (): void {
    $c = $this->c;
    $old = now()->subYears(3);
    $operation = [...$c->depart(true, 'Partie sans tout'), 'occurredAtDevice' => $old->toIso8601String()];

    app('auth')->forgetGuards();
    $results = $this->withHeaders($c->headers['driver'])->postJson('/api/v1/mobile/sync/operations', [
        'protocol' => 1, 'sentAtDevice' => $old->copy()->addMinute()->toIso8601String(), 'operations' => [$operation],
    ])->assertOk()->json('results');

    expect($results[0]['code'] ?? null)->not->toBe('too_old');
});

it('rejoue une opération connue même très ancienne : le journal a parlé', function (): void {
    $c = $this->c;
    $operation = $c->depart(true, 'Partie sans tout');
    [$first] = $c->push('driver', [$operation]);
    MobileOperation::where('operation_id', $operation['operationId'])->update(['occurred_at_device' => now()->subDays(400)]);

    expect($c->push('driver', [[...$operation, 'occurredAtDevice' => now()->subDays(400)->toIso8601String()]])[0])->toEqual($first);
});

it('ne refuse pas sur une horloge qu’on ne sait pas juger : sans `sentAtDevice`, une vieille heure ne prouve rien', function (): void {
    $c = $this->c;
    $operation = [...$c->depart(true, 'Partie sans tout'), 'occurredAtDevice' => now()->subYears(5)->toIso8601String()];

    expect($c->push('driver', [$operation])[0]['code'] ?? null)->not->toBe('too_old');
});

it('ne juge pas une opération sans heure', function (): void {
    $c = $this->c;
    $operation = [...$c->depart(true, 'Partie sans tout'), 'occurredAtDevice' => null];

    expect($c->push('driver', [$operation])[0]['code'] ?? null)->not->toBe('too_old');
});

it('suit la configuration', function (): void {
    config(['retention.mobile_operations.delete_after_days' => 30]);
    $c = $this->c;
    $operation = [...$c->depart(true, 'Partie sans tout'), 'occurredAtDevice' => now()->subDays(31)->toIso8601String()];

    expect(pushOnTime($this, $c, $operation)[0]['code'])->toBe('too_old');
});

it('sert les durées de l’appareil dans les référentiels, depuis la configuration', function (): void {
    $c = $this->c;
    config(['retention.device.accepted_days' => 9, 'retention.device.resolved_files_days' => 21]);

    $settings = $c->pull('driver', 'changes', ['scope' => 'driver'])->json('referentials.settings') ?? $c->pull('driver', 'bootstrap', ['scope' => 'driver'])->json('referentials.settings');

    expect($settings['retention'])->toBe(['acceptedDays' => 9, 'resolvedFilesDays' => 21]);
});

it('sert le fuseau de l’organisation dans le profil mobile', function (): void {
    $c = $this->c;
    $c->org->forceFill(['timezone' => 'Africa/Casablanca'])->save();

    app('auth')->forgetGuards();
    $this->withHeaders($c->headers['driver'])->getJson('/api/v1/mobile/auth/me')->assertOk()
        ->assertJsonPath('data.organization.timezone', 'Africa/Casablanca');
});

it('une dépendance purgée ne s’invente pas : attente sans écriture si l’opération est récente, `too_old` si elle a son âge', function (): void {
    $c = $this->c;
    $earlier = $c->depart(true, 'Partie sans tout');
    $c->push('driver', [$earlier]);
    MobileOperation::where('operation_id', $earlier['operationId'])->delete();
    $recent = [...$c->arrive(), 'dependsOn' => [$earlier['operationId']]];
    $old = [...$c->arrive(), 'dependsOn' => [$earlier['operationId']], 'occurredAtDevice' => now()->subDays(366)->toIso8601String()];

    [$waiting] = pushOnTime($this, $c, $recent);
    [$refused] = pushOnTime($this, $c, $old);

    expect($waiting)->toMatchArray(['result' => 'retry', 'code' => 'dependency_pending'])
        ->and(MobileOperation::where('operation_id', $recent['operationId'])->exists())->toBeFalse()
        ->and($refused)->toMatchArray(['result' => 'rejected', 'code' => 'too_old']);
});
