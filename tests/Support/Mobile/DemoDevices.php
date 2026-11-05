<?php

declare(strict_types=1);

namespace Tests\Support\Mobile;

use App\Modules\Tours\Models\Tour;
use Database\Seeders\DemoMobileSeeder;
use Illuminate\Support\Str;

/**
 * Les deux appareils de la démonstration mobile, par les vraies routes et les comptes semés : ce que `mobile/e2e/` fait
 * à l'écran, envoyé tel que l'application l'enverrait. Une opération reste un tableau.
 */
final class DemoDevices
{
    /** @var array<string, array<string, string>> */
    private array $headers = [];

    public function __construct(private readonly mixed $test)
    {
        foreach (['depot' => DemoMobileSeeder::AGENT_EMAIL, 'driver' => DemoMobileSeeder::DRIVER_EMAIL] as $who => $email) {
            app('auth')->forgetGuards();
            $token = $test->postJson('/api/v1/mobile/auth/login', [
                'email' => $email, 'password' => DemoMobileSeeder::PASSWORD, 'deviceUid' => 'demo-'.$who, 'deviceName' => 'Pixel test', 'platform' => 'android', 'appVersion' => '1.0.0',
            ])->assertOk()->json('data.token');
            $this->headers[$who] = ['Authorization' => 'Bearer '.$token];
        }
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    public function operation(string $type, array $payload, string $tourNumber = 'T-MOI'): array
    {
        $tourId = Tour::where('tour_number', $tourNumber)->value('id');

        return [
            'operationId' => (string) Str::uuid(), 'type' => $type, 'dependsOn' => [], 'entityVersion' => null,
            'target' => ['type' => 'tour', 'id' => $tourId], 'occurredAtDevice' => now()->toIso8601String(), 'payload' => ['tourId' => $tourId, ...$payload],
        ];
    }

    /**
     * @param  list<array<string, mixed>>  $operations
     * @return list<array<string, mixed>>
     */
    public function push(string $who, array $operations): array
    {
        app('auth')->forgetGuards();

        return $this->test->withHeaders($this->headers[$who])->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
    }

    /** @return array<string, mixed> les entités d'un instantané, toutes pages réunies */
    public function pull(string $who, string $scope): array
    {
        $entities = [];
        $next = null;
        do {
            app('auth')->forgetGuards();
            $page = $this->test->withHeaders($this->headers[$who])->getJson('/api/v1/mobile/sync/bootstrap?'.http_build_query(['scope' => $scope, 'after' => $next]))->assertOk()->json();
            $entities = array_merge_recursive($entities, $page['entities']);
            $next = $page['next'] ?? null;
        } while (($page['complete'] ?? true) === false && $next !== null);

        return $entities;
    }
}
