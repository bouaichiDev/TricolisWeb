<?php

use App\Modules\Mobile\Models\MobileDevice;
use App\Modules\Mobile\Models\MobileOperation;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\MobileUsers;

/**
 * Compatibilité de version : tout protocole entre `mobile.protocol_min` et `mobile.protocol` est servi, sur chaque
 * route de synchronisation. Trop ancien : 426, avant toute lecture des opérations (un 422 vaudrait refus du lot et
 * ferait perdre la file de l'appareil). Plus récent que le serveur : erreur temporaire, jamais un refus de lot non plus.
 */
beforeEach(function (): void {
    Storage::fake('local');
    $this->seed();
    [, $this->depot] = MobileUsers::depotAgent(authOrganization());
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    $this->heartbeat = fn (): array => ['operationId' => (string) Str::uuid(), 'type' => 'device.heartbeat', 'occurredAtDevice' => '2026-10-31T08:00:00+01:00'];
    $this->push = fn (array $body) => $this->withHeaders($this->headers)->postJson('/api/v1/mobile/sync/operations', $body);
    $this->scope = "scope=depot:{$this->depot->id}";
});

it('accepte tout protocole entre le minimum et le courant', function (int $protocol): void {
    config(['mobile.protocol_min' => 2, 'mobile.protocol' => 4]);

    ($this->push)(['protocol' => $protocol, 'operations' => [($this->heartbeat)()]])->assertOk()->assertJsonPath('results.0.result', 'accepted');
})->with([2, 3, 4]);

it('répond 426 à un protocole trop ancien, sur l’envoi, avant de valider les opérations', function (): void {
    config(['mobile.protocol_min' => 2, 'mobile.protocol' => 2]);

    ($this->push)(['protocol' => 1, 'operations' => [['operationId' => 'illisible']]])
        ->assertStatus(426)->assertJson(['code' => 'upgrade_required', 'minProtocol' => 2]);

    expect(MobileOperation::count())->toBe(0);
});

it('répond 426 sur chaque route de synchronisation, aussi à l’ancien client qui ne dit pas sa version', function (string $route): void {
    config(['mobile.protocol_min' => 2, 'mobile.protocol' => 2]);
    $request = $this->withHeaders($this->headers + ['Accept' => 'application/json']);

    $response = match ($route) {
        'bootstrap' => $request->get("/api/v1/mobile/sync/bootstrap?{$this->scope}"),
        'changes' => $request->get("/api/v1/mobile/sync/changes?{$this->scope}&since=illisible"),
        'media' => $request->post('/api/v1/mobile/sync/media', ['file' => UploadedFile::fake()->image('a.jpg'), 'sha256' => str_repeat('a', 64), 'operationId' => (string) Str::uuid()]),
    };

    $response->assertStatus(426)->assertJsonPath('code', 'upgrade_required')->assertJsonPath('minProtocol', 2);
})->with(['bootstrap', 'changes', 'media']);

it('sert les routes de lecture à un protocole accepté, qu’il soit dit ou non', function (string $query): void {
    config(['mobile.protocol_min' => 1, 'mobile.protocol' => 2]);

    $this->withHeaders($this->headers)->getJson("/api/v1/mobile/sync/bootstrap?{$this->scope}{$query}")->assertOk();
})->with(['absent' => '', 'dit' => '&protocol=2']);

it('ne refuse pas le lot d’un client plus récent que le serveur : temporaire, la file est gardée', function (): void {
    ($this->push)(['protocol' => 99, 'operations' => [($this->heartbeat)()]])
        ->assertStatus(400)->assertJson(['code' => 'protocol_unsupported', 'maxProtocol' => 1]);

    expect(MobileOperation::count())->toBe(0);
});

it('garde le refus de forme d’un envoi sans protocole lisible', function (mixed $protocol): void {
    ($this->push)(['protocol' => $protocol, 'operations' => [($this->heartbeat)()]])->assertUnprocessable();
})->with(['texte' => 'abc', 'absent' => null]);

it('laisse la révocation passer avant le protocole', function (): void {
    config(['mobile.protocol_min' => 2, 'mobile.protocol' => 2]);
    MobileDevice::query()->update(['revoked_at' => now()]);

    ($this->push)(['protocol' => 1, 'operations' => [($this->heartbeat)()]])->assertForbidden()->assertJsonPath('code', 'access_revoked');
});

it('compte les médias à part : deux cents photos ne consomment pas le budget de synchronisation', function (): void {
    config(['mobile.rate_limits.media_per_minute' => 3, 'mobile.rate_limits.sync_per_minute' => 2]);
    $file = UploadedFile::fake()->image('a.jpg', 16, 16);
    $send = fn () => $this->withHeaders($this->headers + ['Accept' => 'application/json'])
        ->post('/api/v1/mobile/sync/media', ['file' => $file, 'sha256' => hash_file('sha256', $file->getRealPath()), 'operationId' => (string) Str::uuid()]);

    foreach (range(1, 3) as $ignored) {
        $send()->assertSuccessful();
    }
    $send()->assertTooManyRequests();

    // Le budget de synchronisation est intact, et s'épuise de son côté.
    foreach (range(1, 2) as $ignored) {
        ($this->push)(['protocol' => 1, 'operations' => [($this->heartbeat)()]])->assertOk();
    }
    ($this->push)(['protocol' => 1, 'operations' => [($this->heartbeat)()]])->assertTooManyRequests();
});

it('compte les pages du téléchargement initial à part : un long téléchargement ne bloque ni l’envoi ni les changements', function (): void {
    config(['mobile.rate_limits.bootstrap_per_minute' => 2, 'mobile.rate_limits.sync_per_minute' => 1]);
    $page = fn () => $this->withHeaders($this->headers)->getJson("/api/v1/mobile/sync/bootstrap?{$this->scope}");

    $page()->assertOk();
    $page()->assertOk();
    $page()->assertTooManyRequests();

    ($this->push)(['protocol' => 1, 'operations' => [($this->heartbeat)()]])->assertOk();
    ($this->push)(['protocol' => 1, 'operations' => [($this->heartbeat)()]])->assertTooManyRequests();
});

it('laisse au téléchargement initial de quoi finir 50 000 colis en moins de deux minutes', function (): void {
    $pages = (int) ceil(50000 / config('mobile.sync.page_size'));

    expect(config('mobile.rate_limits.bootstrap_per_minute'))->toBeGreaterThanOrEqual((int) ceil($pages / 2));
});
