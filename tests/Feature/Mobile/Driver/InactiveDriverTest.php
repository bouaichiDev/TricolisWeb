<?php

use App\Modules\Drivers\Models\Driver;
use Illuminate\Support\Facades\Storage;
use Tests\Support\Mobile\Restitution;
use Tests\Support\MobileUsers;

/**
 * Une fiche chauffeur non active ferme l'espace chauffeur : ni tournée, ni livraison, ni temps. Mais un colis physique
 * doit pouvoir revenir : le déchargement, la fin de déchargement et la restitution déjà en file passent encore, et le
 * dépôt peut toujours reprendre le colis sans le chauffeur.
 */
beforeEach(function (): void {
    Storage::fake('local');
    $this->seed();
    $this->r = Restitution::loaded($this);
    $this->c = $this->r->c;
    $this->deactivate = fn () => Driver::whereKey($this->c->driver->id)->update(['status' => 'inactive']);
});

it('retire l’espace chauffeur et le périmètre d’une fiche inactive', function (string $status): void {
    $this->c->pull('driver', 'bootstrap', ['scope' => 'driver'])->assertOk();
    Driver::whereKey($this->c->driver->id)->update(['status' => $status]);
    app('auth')->forgetGuards();

    $me = $this->withHeaders($this->c->headers['driver'])->getJson('/api/v1/mobile/auth/me')->assertOk();

    expect($me->json('data.spaces'))->not->toContain('driver')->and($me->json('data.driver'))->toBeNull();
    $this->c->pull('driver', 'bootstrap', ['scope' => 'driver'])->assertForbidden()->assertJsonPath('code', 'scope_revoked');
    $this->c->pull('driver', 'changes', ['scope' => 'driver', 'since' => 'x'])->assertForbidden()->assertJsonPath('code', 'scope_revoked');
})->with(['inactive', 'statut-inconnu']);

it('refuse la connexion d’un compte qui n’a que cette fiche', function (): void {
    ($this->deactivate)();
    app('auth')->forgetGuards();

    MobileUsers::login($this, 'chauffeur@depot.test')->assertForbidden()->assertJsonPath('code', 'mobile_nothing_assigned');
});

it('refuse livraison, arrivée et temps à une fiche inactive', function (): void {
    ($this->deactivate)();

    [$arrive, $deliver, $activity] = $this->c->push('driver', [
        $this->c->arrive(),
        $this->c->deliver('C-1'),
        $this->c->operation('driver.activity.start', ['activityType' => 'work', 'activityId' => (string) str()->ulid()]),
    ]);

    expect($arrive['result'])->toBe('rejected')
        ->and($deliver['result'])->toBe('rejected')
        ->and($activity['result'])->toBe('rejected')
        ->and($this->c->line('C-1')->status)->toBe('loaded');
});

it('laisse redescendre un colis du camion : déchargement et fin de déchargement', function (): void {
    ($this->deactivate)();

    [$unload, , $submit] = $this->c->push('driver', [$this->c->unload('C-1'), $this->c->unload('C-2'), $this->c->submitReturn()]);

    expect($unload['result'])->toBe('accepted')
        ->and($submit['result'])->toBe('accepted')
        ->and($this->c->line('C-1')->status)->toBe('unloaded');
});

it('laisse passer une restitution en file', function (): void {
    $this->r->reassign();
    ($this->deactivate)();

    [$result] = $this->c->push('driver', [$this->r->restitute('C-1')]);

    expect($result['result'])->toBe('accepted')
        ->and($this->c->line('C-1')->status)->toBe('unloaded');
});

it('laisse au dépôt le recours de reprendre le colis sans le chauffeur', function (): void {
    ($this->deactivate)();

    [$result] = $this->c->push('depot', [$this->c->confirm('C-1')]);

    expect($result['result'])->toBe('accepted')
        ->and($this->c->line('C-1')->status)->toBe('returned');
});
