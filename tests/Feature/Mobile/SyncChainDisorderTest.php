<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\TourReturnLine;
use Tests\Support\Mobile\SyncChain;

/**
 * Les deux appareils n'ont pas le réseau au même moment : les gestes arrivent dans un autre ordre que celui du terrain.
 * Aucun état n'est écrasé ; ce qui ne peut pas encore passer rend un conflit, et l'appareil renvoie une opération neuve.
 */
beforeEach(function (): void {
    $this->seed();
    $this->c = SyncChain::start($this);
});

it('met en conflit un chargement arrivé avant la préparation, puis le réussit en tournée partie', function (): void {
    $c = $this->c;

    [$early] = $c->push('driver', [$c->load('C-1')]);
    [$left] = $c->push('driver', [$c->depart(true, 'Préparation pas encore reçue')]);

    expect($early['result'])->toBe('conflict')->and($early['current']['preparation'])->toBe('pending')
        ->and($left['result'])->toBe('accepted')->and($c->tour->fresh()->status)->toBe(TourStatus::IN_PROGRESS);

    [$prepared] = $c->push('depot', [$c->prepare('C-1')]);
    [$resent] = $c->push('driver', [$c->load('C-1')]);

    expect($prepared['result'])->toBe('accepted')
        ->and($resent['result'])->toBe('accepted')->and($resent['data']['preparation'])->toBe('loaded')
        ->and($c->line('C-1')->status)->toBe('loaded')
        ->and(AuditLog::where('action', 'order_service_package.loaded')->sole()->new_values['tourId'])->toBe($c->tour->id);
});

it('met en conflit une livraison arrivée avant le chargement, sans rien écrire, puis la réussit', function (): void {
    $c = $this->c;
    $c->push('depot', [$c->prepare('C-1')]);
    $c->push('driver', [$c->depart(true, 'Partie sans tout'), $c->arrive()]);

    [$early] = $c->push('driver', [$c->deliver('C-1')]);

    expect($early['result'])->toBe('conflict')->and($early['current']['preparation'])->toBe('prepared')
        ->and($c->line('C-1')->status)->toBe('prepared');

    [$loaded, $delivered] = $c->push('driver', [$c->load('C-1'), $c->deliver('C-1')]);

    expect($loaded['result'])->toBe('accepted')->and($delivered['result'])->toBe('accepted')
        ->and($c->line('C-1')->status)->toBe('delivered');
});

it('refuse une livraison à un arrêt pas encore atteint : l’arrivée n’est pas supposée', function (): void {
    $c = $this->c;
    $c->push('depot', [$c->prepare('C-1')]);
    $c->push('driver', [$c->load('C-1'), $c->depart(true, 'Partie sans tout')]);

    [$result] = $c->push('driver', [$c->deliver('C-1')]);

    expect($result)->toMatchArray(['result' => 'rejected', 'code' => 'invalid'])->and($c->line('C-1')->status)->toBe('loaded');
});

it('accepte la confirmation du dépôt avant le déchargement du chauffeur : le scan tardif ne fait pas régresser', function (): void {
    $c = $this->c;
    $c->push('depot', [$c->prepare('C-1')]);
    $c->push('driver', [$c->load('C-1'), $c->depart(true, 'Partie sans tout')]);

    [$confirmed] = $c->push('depot', [$c->confirm('C-1')]);

    expect($confirmed['result'])->toBe('accepted')->and($c->line('C-1')->status)->toBe('returned')
        ->and(AuditLog::where('action', 'order_service_package.returned')->sole()->new_values)->toMatchArray(['driverScanned' => false]);

    [$unloaded] = $c->push('driver', [$c->unload('C-1')]);

    expect($unloaded['result'])->toBe('accepted')->and($c->line('C-1')->status)->toBe('returned')
        ->and(TourReturnLine::sole()->unload_condition)->toBe('ok')->and(TourReturnLine::sole()->confirmed_at)->not->toBeNull()
        ->and(AuditLog::where('action', 'order_service_package.unloaded')->sole()->new_values)->toMatchArray(['late' => true, 'status' => 'returned']);
});

it('garde la confirmation et le scan au retour réservés aux colis chargés : jamais chargé, conflit', function (): void {
    $c = $this->c;
    $c->push('depot', [$c->prepare('C-1')]);
    $c->push('driver', [$c->depart(true, 'Partie sans tout')]);

    [$unload] = $c->push('driver', [$c->unload('C-1')]);
    [$confirm] = $c->push('depot', [$c->confirm('C-1')]);

    expect($unload['result'])->toBe('conflict')->and($confirm['result'])->toBe('conflict')
        ->and($c->line('C-1')->status)->toBe('prepared')->and(TourReturnLine::count())->toBe(0);
});

it('met en conflit une préparation décidée sur un état périmé par le chargement déjà passé', function (): void {
    $c = $this->c;
    $c->push('depot', [$c->prepare('C-1')]);
    $c->push('driver', [$c->load('C-1')]);

    [$late] = $c->push('depot', [$c->prepare('C-1', 'prepared', 'pending')]);

    // « Chargé » ne se re-prépare pas : refus définitif, et le colis reste dans le camion.
    expect($late)->toMatchArray(['result' => 'rejected', 'code' => 'invalid'])->and($c->line('C-1')->status)->toBe('loaded');
});
